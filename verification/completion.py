"""Fields after normalization. Missing = 0, explicitly cleared = -1, value > 0."""
import json
from pathlib import Path

import z3 as z

from verification.proof import check

EPSILON = z.RealVal("1/1000000000000")


def field_checks():
    value, saved, master = z.Ints("input saved master")
    same, unset, fixed = z.Bools("sameForm unsetSpecies fixed")
    domain = [value >= -1, saved >= 0, master >= 0]
    prior = z.If(z.Or(same, unset), saved, 0)
    result = z.If(value != 0, value, z.If(prior > 0, prior, z.If(fixed, master, 0)))
    yield check("field/observed-or-cleared", [*domain, value != 0], result == value)
    yield check("field/saved-first", [*domain, value == 0, saved > 0, z.Or(same, unset)], result == saved)
    yield check("field/no-foreign-or-changeable", [*domain, value == 0, z.Not(same), z.Not(unset)],
                result == z.If(fixed, master, 0))
    yield check("field/missing-fixed", [*domain, value == 0, prior == 0, fixed], result == master)


def fixed_slot_width():
    # Names can be renamed to 1..width only if each one maps to at most one count.
    path = Path(__file__).parents[1] / "src/data/pokemon-master.json"
    sizes = []
    for entry in json.loads(path.read_text(encoding="utf-8"))["pokemon"]:
        for slot in entry["ingredientSlots"]:
            if slot.get("customizable"):
                continue
            rows = slot["candidates"]
            if len({r["name"] for r in rows}) != len(rows) or any(r["count"] <= 0 for r in rows):
                raise ValueError(f"Invalid fixed slot: {entry['id']} Lv.{slot['unlockLevel']}")
            sizes.append(len(rows))
    return max(sizes)


def resolve_slot(counts, name, count, custom, hold, automatic):
    """Return the form values for one slot, after resolving any saved count."""
    matches = [z.And(q > 0, z.Or(count <= 0, count == q)) for q in counts]
    size = z.Sum([z.If(m, 1, 0) for m in matches])
    unique = z.And(z.Not(hold), z.Not(custom), count != -1, size == 1)
    only = z.Sum([z.If(m, i, 0) for i, m in enumerate(matches, 1)])
    filled = z.If(name != 0, name, z.If(automatic > 0, automatic, z.If(unique, only, 0)))
    lookup = z.Sum([z.If(filled == i, q, 0) for i, q in enumerate(counts, 1)])
    quantity = z.If(z.Or(count != 0, custom), count, lookup)
    return filled, quantity


def slot_checks(width):
    counts = [z.Int(f"q{i}") for i in range(1, width + 1)]
    name, raw, saved, previous, image = z.Ints("name raw saved previous image")
    custom, hold, eligible = z.Bools("custom hold savedEligible")
    # previous=0 denotes a saved blank name. Blank input is null for saved-name comparison.
    prior = z.If(z.And(eligible, previous == z.If(name > 0, name, 0)), saved, 0)
    count = z.If(raw != 0, raw, prior)
    # reviewIngredient only supplies a name supported by the observed count.
    supported = z.Or([z.And(image == i, q == count) for i, q in enumerate(counts, 1)])
    domain = [name >= -1, raw >= -1, saved >= 0, previous >= 0, image >= 0,
              *[q >= 0 for q in counts],
              z.Implies(image > 0, z.And(z.Not(custom), raw > 0, supported))]
    n, c = resolve_slot(counts, name, count, custom, hold, image)
    yield check("slot/preserve", domain, z.And(z.Implies(name != 0, n == name),
                z.Implies(raw != 0, c == raw), z.Implies(z.And(raw == 0, prior > 0), c == saved)))
    yield check("slot/no-custom-fill", [*domain, custom], z.And(n == name, c == count))
    yield check("slot/hold-or-clear", [*domain, name == 0, image == 0, z.Or(hold, count == -1)], n == 0)
    yield check("slot/accepted-image", [*domain, image > 0, name == 0], z.And(n == image, c == raw))

    # Declarative reference: every compatible row must agree with the chosen pair.
    # An unrelated input name or count leaves the other field missing.
    rows = [z.And(q > 0, z.Or(name == 0, name == i), z.Or(count == 0, count == q))
            for i, q in enumerate(counts, 1)]
    unique = z.PbEq([(row, 1) for row in rows], 1)
    pair = z.Or([z.And(row, n == i, c == q) for i, (row, q) in enumerate(zip(rows, counts), 1)])
    base = [*domain, z.Not(custom), image == 0]
    for label, available in [
        ("name-to-count", [name > 0, count == 0]),
        ("count-to-name", [name == 0, count > 0, z.Not(hold)]),
        ("missing-pair", [name == 0, count == 0, z.Not(hold)]),
    ]:
        yield check(f"slot/{label}", [*base, *available],
                    z.If(unique, pair, z.And(n == name, c == count)))
    yield check("slot/no-ambiguous-fill", [*base, name == 0, count >= 0,
                z.PbGe([(row, 1) for row in rows], 2)], z.And(n == 0, c == count))
    yield from clipped_first_checks()


def clipped_first_checks():
    # With no usable image, compare a representative fixed pair to every other
    # leader via the two agreement flags. A missing or variable slot blocks both.
    name, count, food, amount = z.Ints("inputName inputCount firstFood firstCount")
    first, fixed, same_food, same_count = z.Bools("initial allLeadersFixed sameFood sameCount")
    compatible, trusted = z.Bools("compatibleSelection trustedCount")
    domain = [name >= -1, count >= -1, food > 0, amount > 0]
    consensus = z.And(first, fixed, same_food, same_count, compatible)
    apply = z.And(consensus, name == 0, z.Or(count == 0, z.And(trusted, count == amount)))
    filled = z.If(apply, food, name)
    quantity = z.If(z.And(apply, count == 0), amount, count)
    yield check("slot/clipped-common-pair", [*domain, consensus, name == 0,
                z.Or(count == 0, z.And(trusted, count == amount))], z.And(filled == food, quantity == amount))
    yield check("slot/clipped-no-consensus", [*domain, z.Not(consensus)],
                z.And(filled == name, quantity == count))
    yield check("slot/clipped-preserve", domain, z.And(z.Implies(name != 0, filled == name),
                z.Implies(count != 0, quantity == count),
                z.Implies(z.And(count != 0, z.Or(z.Not(trusted), count != amount)), filled == name)))


def accepted_image(score, runner, has_count, excluded, clipped, unlocked, support, compatible, narrowed, *, later):
    # Use the scores before adding the partial dictionary. With no original match, score is zero.
    single = z.Or(runner == 0, score - runner > EPSILON)
    admitted = z.And(has_count, score > 0, z.Not(excluded), single)
    strong = z.If(later, z.And(score >= z.RealVal("0.94"), score - runner >= z.RealVal("0.015")),
                  score >= z.RealVal("0.985"))
    normal = z.And(z.Not(clipped), unlocked, strong, support, compatible)
    return z.And(admitted, z.Or(normal, z.And(later, narrowed)))


def image_checks():
    # Abstract a nonempty leader group by whether it has dissent or ambiguity.
    # The selected form, when explicit, substitutes for the independent group.
    score, runner = z.Reals("score runner")
    has_count, excluded, clipped, unlocked = z.Bools("hasCount excluded clipped unlocked")
    explicit, selected, selected_ok, selected_unique = z.Bools("explicit selected selectedOK selectedUnique")
    independent, unanimous, unique, tied, compatible = z.Bools("independent unanimous unique tied compatible")
    later, tied_unique = z.Bools("laterSlot tiedUnique")
    domain = [score >= 0, score <= 1, runner >= 0, runner <= score,
              z.Implies(selected_unique, selected_ok), z.Implies(unique, unanimous), z.Implies(tied_unique, compatible)]
    single = z.Or(runner == 0, score - runner > EPSILON)
    admitted = z.And(has_count, score > 0, z.Not(excluded), single)
    support = z.If(explicit, z.And(selected, selected_ok), z.And(independent, unanimous))
    narrowed = z.If(explicit, z.And(selected, selected_unique), z.And(independent, unique))
    current = z.If(selected, selected_ok, z.And(tied, compatible))
    current_unique = z.If(selected, selected_unique, z.And(tied, tied_unique))
    by_count = z.And(narrowed, z.If(clipped, z.Implies(selected, selected_unique), current_unique))
    fill = accepted_image(score, runner, has_count, excluded, clipped, unlocked, support, current, by_count, later=later)
    yield check("image/original-first", [*domain, fill],
                z.And(has_count, z.Not(excluded), single, support, z.Implies(explicit, selected)))
    strong_later = z.And(score * 1000 >= 940, (score - runner) * 1000 >= 15)
    yield check("image/normal", [*domain, fill, z.Not(clipped)],
                z.And(current, z.Or(z.And(unlocked, z.If(later, strong_later, score * 1000 >= 985)),
                      z.And(later, current_unique, z.Implies(z.Not(explicit), z.And(independent, unique))))))
    yield check("image/allow-later-by-score", [*domain, admitted, later, z.Not(clipped), unlocked,
                strong_later, support, current, z.Not(current_unique)], fill)
    yield check("image/allow-later-unanimous", [*domain, admitted, later, z.Not(clipped),
                z.Not(explicit), independent, unique, current_unique], fill)
    yield check("image/clipped-later-only", [*domain, clipped, fill],
                z.And(later, z.Implies(selected, selected_unique), z.Implies(z.Not(explicit), z.And(independent, unique))))
    yield check("image/no-self-approval", [*domain, z.Not(explicit), z.Not(independent)], z.Not(fill))
    yield check("image/allow-clipped-unanimous", [*domain, admitted, clipped, later, z.Not(explicit),
                independent, unique, z.Implies(selected, selected_unique)], fill)
