"""Source separation, error margins and falsifiable limits of the OCR rules."""
import z3 as z

from verification.completion import accepted_image, resolve_slot
from verification.proof import check
from verification.scoring import aggregate, food_points, signed, skill_points


def source_checks(width):
    # Two runs agree on raw observations but may select completely different
    # forms. For any deterministic consumer, equal projected inputs suffice.
    raw, manual, linked, inferred = z.Ints("raw manual linked inferred")
    trusted, allow_inference = z.Bools("trusted allowInference")
    domain = [raw >= 0, manual >= -1, linked >= 0, inferred >= 0]
    effective = z.If(manual != 0, manual, z.If(trusted, raw, 0))
    displayed = z.If(effective != 0, effective, z.If(linked > 0, linked, inferred))
    projected = z.If(z.Or(manual != 0, z.And(trusted, raw > 0)), displayed, 0)
    yield check("source/observed-only", domain,
                projected == z.If(manual == -1, -1, z.If(manual > 0, manual, z.If(trusted, raw, 0))))
    yield check("source/untrusted-or-linked", [*domain, manual == 0, z.Not(trusted), displayed > 0],
                projected == 0)
    # Type and specialty fallback use the original berry inference, never the
    # effective value for the selected species. Manual deletion suppresses it.
    fallback = z.If(manual == 0, z.If(allow_inference, raw, 0), manual)
    yield check("source/no-fallback-on-clear", [*domain, manual == -1], fallback == -1)

    name, count, original = z.Ints("name count originalImage")
    is_manual, accepted = z.Bools("isManual accepted")
    domain = [name >= -1, count >= -1, original >= 0, z.Implies(is_manual, name != 0)]
    worlds = []
    for suffix in ("a", "b"):
        quantities = [z.Int(f"{suffix}{i}") for i in range(width)]
        hold, variable = z.Bools(f"hold{suffix} variable{suffix}")
        auto = z.Int(f"automatic{suffix}")
        domain += [auto >= 0, *[q >= 0 for q in quantities]]
        n, c = resolve_slot(quantities, name, count, variable, hold, auto)
        # A manual name suppresses the image, even when it was explicitly cleared.
        evidence = (z.If(is_manual, n, z.If(accepted, original, 0)),
                    z.If(z.And(trusted, count > 0), c, 0), z.If(is_manual, 0, original))
        learn = z.And(is_manual, n > 0)
        worlds.append((n, c, *evidence, learn))
    a, b = worlds
    yield check("source/slot-noninterference", [*domain, z.Or(a[0] != b[0], a[1] != b[1])],
                z.And([x == y for x, y in zip(a[2:], b[2:])]))
    yield check("source/no-learning-from-fill", [*domain, z.Not(is_manual), a[0] > 0], z.Not(a[-1]))

    # When reviewing the same slot, remove nickname and image/name, retaining
    # its independently read count. Other observations are common to both runs.
    fixed, present, fits = z.Bools("fixed countPresent fitsCount")
    other = z.Reals("skill type specialty nextSlot lastSlot")
    manual_type, manual_specialty = z.Bools("manualType manualSpecialty")

    def review(nickname, has_image, fits_pair, weak, omit):
        name_used = z.And(has_image, z.Not(omit))
        term = food_points(fixed, name_used, present, z.If(name_used, fits_pair, fits), z.If(omit, 0, weak))
        return aggregate(z.And(nickname, z.Not(omit)), *other[:3], [term, *other[3:]],
                         manual_type, manual_specialty)

    nickname, image, pair = z.Bools("nickname image pair")
    reduced = review(nickname, image, pair, z.Real("weak"), omit=True)
    # Compare to an independently constructed input containing only the count
    # in this slot, including when the slot is unregistered or customizable.
    count_only = signed(z.And(fixed, present), fits, 1)
    reference = aggregate(False, *other[:3], [count_only, *other[3:]], manual_type, manual_specialty)
    yield check("source/independent-review", [],
                z.And([x == y for x, y in zip(reduced, reference)]))


def margin_checks():
    # Error budget is in changed *score terms*, not number of OCR characters.
    # Include all terms affected by a shared input, e.g. first food and specialty.
    assumptions, before, after, losses = [], [], [], []
    for i, weight in enumerate((2, 3, 3, 2, 4, 4, 4)):
        x, y, u, v = z.Reals(f"x{i} y{i} u{i} v{i}")
        lo = 0 if i == 0 else -weight
        assumptions.extend(z.And(t >= lo, t <= weight) for t in (x, y, u, v))
        before.append(x - y)
        after.append(u - v)
        losses.append(z.If(z.And(x == u, y == v), 0, 2 * (weight - lo)))
    yield check("noise/margin-bound", assumptions,
                z.Sum(before) - z.Sum(after) <= z.Sum(losses))
    yield check("noise/strict-lead", [*assumptions, z.Sum(before) > z.Sum(losses)],
                z.Sum(after) > 0)


def forms(food_is_regional, water, type_weight=3, read_type=True, read_food=True):
    # The two Wooper forms agree on their name, skill, and first quantity.
    # Check the fixture against the app and all competitors in derivation.test.ts.
    def candidate(regional):
        same_food = food_is_regional == regional
        food = food_points(True, read_food, True, z.Or(z.Not(read_food), same_food), 0)
        return aggregate(True, skill_points(True, True, True, False),
                         signed(read_type, water != regional, type_weight), 0, [food, 0, 0], False, False,
                         initial_name=signed(read_food, same_food, 1))

    return candidate(False), candidate(True)


def form_checks():
    water, cocoa = z.Bools("water cocoa")
    a, b = forms(cocoa, water)
    conflict = water == cocoa
    yield check("forms/conflicting-rank", [conflict],
                z.And(a.score == z.If(water, 4, 6), b.score == z.If(water, 6, 4)))
    # Test the prefill decision for either hypothetical sole leader.
    yield check("forms/conflicting-hold", [conflict],
                z.And(z.Not(a.prefill(True, False, False)), z.Not(b.prefill(True, False, False))))
    yield check("forms/corrected-prefill", [z.Not(conflict)],
                z.If(water, z.And(a.score > b.score, a.prefill(True, False, False)),
                     z.And(b.score > a.score, b.prefill(True, False, False))))


def weight_checks():
    # Same conflicting observation, different true forms. Let x and y be
    # arbitrary frequencies of those two cases, without assuming error rates.
    t, f = z.Reals("typeWeight pairWeight")
    x, y = z.Ints("foodErrors typeErrors")
    domain = [t > 0, f > 0, x >= 0, y >= 0, x + y > 0]
    regular, regional = 5 + t - f, 5 - t + f
    successes = z.If(regular > regional, x, 0) + z.If(regional > regular, y, 0)
    optimum = z.If(x > y, x, y)
    yield check("weights/best-possible", domain, successes <= optimum)
    yield check("weights/optimal-iff", domain,
                (successes == optimum) == z.Or(z.And(t > f, x >= y), z.And(t < f, y >= x)))
    yield check("weights/current-optimal-iff", [*domain, t == 3, f == 4],
                (successes == optimum) == (y >= x))

    # #106. Keep all non-type score terms fixed. The answer has a known
    # type, while the competitor's type may be absent.
    read, correct, known, same = z.Bools("readType correctType rivalKnown rivalMatches")
    other = z.Real("otherMargin")

    def margin(weight):
        return other + signed(read, correct, weight) - signed(z.And(read, known), same, weight)

    yield check("weights/type-margin", [],
                z.If(read, z.If(correct, margin(5) >= margin(3), margin(5) <= margin(3)),
                     margin(5) == margin(3)))


def limits():
    """Claims expected to be false. Keep their SAT witnesses out of proof totals."""
    n, k, t, d = z.Bools("name skill type specialty")
    read = z.Bools("initial middle last")
    clean = aggregate(n, signed(k, True, 3), signed(t, True, 3), signed(d, True, 2),
                      [food_points(True, x, x, True, 0) for x in read], False, False)
    yield check("limit/always-retained", [], clean.matches > 0)

    read_type, read_food = z.Bools("readType readFoodName")
    a, b = forms(False, True, read_type=read_type, read_food=read_food)
    yield check("limit/correct-implies-unique", [], z.Or(a.score != b.score, a.conflicts != b.conflicts))

    # Two names share the same count. The selected fixed slot supports the
    # original leader but cannot resolve the name by quantity alone.
    score, runner = z.Reals("first second")
    clipped = z.Bool("clipped")
    automatic = accepted_image(score, runner, True, False, clipped, True, True, True, False, later=True)
    yield check("limit/image-requires-unique-quantity", [runner > 0, runner <= score, score <= 1],
                z.Not(automatic))

    wrong_food = z.Bool("regionalFood")
    a, b = forms(wrong_food, True, read_type=read_type)
    yield check("limit/one-error-never-misleads", [],
                z.Not(z.And(b.score > a.score, b.prefill(True, b.score == a.score, False))))
    a, b = forms(wrong_food, True)
    alternative = z.Int("alternativeTypeWeight")
    alt_a, alt_b = forms(wrong_food, True, alternative)
    yield check("limit/weights-optimal-for-every-sample", [alternative > 0],
                z.Implies(alt_a.score > alt_b.score, a.score > b.score))
