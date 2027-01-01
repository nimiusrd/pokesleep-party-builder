"""Species scoring after OCR normalization, with exact rational similarities."""
from typing import NamedTuple

import z3 as z

from verification.completion import EPSILON
from verification.proof import check, one_of


def signed(available, same, weight):
    return z.If(available, z.If(same, weight, -weight), 0)


def weak_image(scores, compatible):
    # First compatible name in the filtered list. The weight uses the earliest
    # score within epsilon, even if that earlier name did not fit the count.
    points = z.RealVal(0)
    for i in reversed(range(len(scores))):
        weight = 1 + 2 * scores[i] / (i + 1)
        for j in reversed(range(i)):
            weight = z.If(scores[j] - scores[i] <= EPSILON, 1 + 2 * scores[i] / (j + 1), weight)
        points = z.If(compatible[i], weight, points)
    return points


def food_points(fixed, name, count, same, weak):
    weight = z.If(name, z.If(count, 4, 3), 1)
    use_image = z.And(count, z.Or(z.Not(name), z.Not(same)), weak > 0)
    return z.If(z.And(fixed, z.Or(name, count)), z.If(use_image, weak, signed(True, same, weight)), 0)


def food_checks(width):
    scores = z.Reals("first second third")
    fits = z.Bools("fits1 fits2 fits3")
    valid = [scores[0] <= 1, scores[-1] >= 0, scores[0] >= scores[1], scores[1] >= scores[2],
             *[z.Implies(ok, s > 0) for s, ok in zip(scores, fits)]]
    weak = weak_image(scores, fits)
    yield check("score/image-bounds", valid,
                z.If(z.Or(*fits), z.And(weak > 1, weak <= 3), weak == 0))
    for i, score in enumerate(scores):
        # Independent rank definition, one plus the number of strictly better scores.
        rank = 1 + z.Sum([z.If(s > score + EPSILON, 1, 0) for s in scores])
        yield check(f"score/image-first-fit-{i + 1}", [*valid, fits[i], *[z.Not(v) for v in fits[:i]]],
                    z.Or([z.And(rank == r, (weak - 1) * r == 2 * score) for r in (1, 2, 3)]))
    fixed, name, count, same = z.Bools("fixed name count same")
    term = food_points(fixed, name, count, same, weak)
    use = z.And(count, z.Or(z.Not(name), z.Not(same)), z.Or(*fits))
    yield check("score/slot-once", valid, term == z.If(fixed,
                z.If(use, weak, z.If(same, 1, -1) * (z.If(name, 3, 0) + z.If(count, 1, 0))), 0))
    yield check("score/no-promotion-without-count", [*valid, z.Not(count), z.Not(name)], term == 0)

    # Generate one true row of a fixed slot. Observe either, both, or neither
    # component. Compare the implementation's filter-by-count then search-by-name
    # with a single existential match over pairs.
    quantities = [z.Int(f"quantity{i}") for i in range(1, width + 1)]
    food, amount = z.Ints("food quantity")
    slot = [food > 0, amount > 0, *[q >= 0 for q in quantities]]
    options = [z.And(q > 0, z.Or(z.Not(count), q == amount)) for q in quantities]
    accepted = z.Or([z.And(option, z.Or(z.Not(name), food == i))
                     for i, option in enumerate(options, 1)])
    match = z.Or([z.And(food == i, amount == q) for i, q in enumerate(quantities, 1)])
    yield check("score/same-row", [*slot, name, count], accepted == match)
    points = food_points(True, name, count, accepted, weak)
    yield check("score/retain-correct-row", [*slot, *valid, match, z.Or(name, count)], points > 0)
    # With coherent comparisons and no competing image, missing components
    # cannot improve a rival's slot contribution beyond the true candidate's.
    rival = food_points(fixed, name, count, same, 0)
    yield check("score/clean-slot-dominance", [*slot, match],
                food_points(True, name, count, accepted, 0) >= rival)


def skill_points(present, same, recognized, changeable):
    return signed(z.And(present, z.Or(same, z.And(recognized, z.Not(changeable)))), same, 3)


def specialty_points(manual, kind, berries, food, counted):
    # Positive manual value is a specialty ID, -1 is a manual hold. 0 means infer.
    # 0 in a count field means both possible counts remain.
    use_food = z.And(z.Not(counted), kind != 4)
    same = z.And(z.Or(berries == 0, berries == z.If(one_of(kind, (1, 4)), 2, 1)),
                 z.Or(z.Not(use_food), food == 0, food == z.If(one_of(kind, (2, 4)), 2, 1)))
    informative = z.Or(berries != 0, z.And(use_food, food != 0))
    return z.If(manual == 0, signed(informative, same, 2), signed(manual > 0, manual == kind, 2))


def trait_checks():
    present, same, recognized, changeable = z.Bools("present same recognized changeable")
    skill = skill_points(present, same, recognized, changeable)
    yield check("score/skill", [], z.And((skill > 0) == z.And(present, same),
                (skill < 0) == z.And(present, z.Not(same), recognized, z.Not(changeable)),
                one_of(skill, (-3, 0, 3))))
    manual, kind, berries, food = z.Ints("manual kind berries food")
    counted = z.Bool("counted")
    domain = [manual >= -1, manual <= 4, kind >= 1, kind <= 4,
              berries >= 0, berries <= 2, food >= 0, food <= 2]
    term = specialty_points(manual, kind, berries, food, counted)
    yield check("score/manual-specialty", [*domain, manual != 0],
                term == z.If(manual < 0, 0, z.If(manual == kind, 2, -2)))
    yield check("score/no-double-count", [*domain, z.Or(counted, kind == 4)],
                term == specialty_points(manual, kind, berries, 0, False))
    pairs = [(2, 1), (1, 2), (1, 1), (2, 2)]
    allowed = [z.And(z.Or(berries == 0, berries == b),
                     z.Or(counted, kind == 4, food == 0, food == f)) for b, f in pairs]
    matches = z.Or([z.And(kind == i, ok) for i, ok in enumerate(allowed, 1)])
    yield check("score/specialty-agreement", [*domain, manual == 0],
                term == z.If(z.And(*allowed), 0, z.If(matches, 2, -2)))


class Result(NamedTuple):
    score: z.ArithRef
    matches: z.ArithRef
    conflicts: z.ArithRef
    direct: z.BoolRef
    type_food_conflict: z.BoolRef

    def prefill(self, same_name, tied, uncertain):
        name_only = z.And(same_name, self.matches == 1)
        return z.And(self.direct, z.Not(tied), z.Not(name_only), z.Not(self.type_food_conflict),
                     z.Not(z.And(uncertain, self.conflicts > 0)))


def aggregate(same_name, skill, type_points, specialty, foods, manual_type, manual_specialty,
              *, initial_name=0):
    # Compare the observed name before any weak image substitution. Zero means
    # the name is unavailable or the initial slot is not a known fixed slot.
    conflict = z.And(type_points != 0, initial_name != 0, z.Or(type_points < 0, initial_name < 0))
    terms = [z.If(same_name, 2, 0), skill, type_points, specialty, *foods]
    direct = z.Or(same_name, skill > 0, z.And(type_points > 0, manual_type),
                  z.And(specialty > 0, manual_specialty), *[f > 0 for f in foods])
    return Result(z.Sum(terms), z.Sum([z.If(t > 0, 1, 0) for t in terms]),
                  z.Sum([z.If(t < 0, 1, 0) for t in terms]), direct, conflict)


def score_checks():
    same_name, manual_type, manual_specialty, tied, uncertain = z.Bools(
        "sameName manualType manualSpecialty tied uncertain")
    skill, typ, specialty, initial = z.Ints("skill type specialty initialName")
    foods = z.Reals("food1 food2 food3")
    domain = [*[one_of(v, (-1, 0, 1)) for v in (skill, typ, specialty, initial)],
              *[z.And(f >= -4, f <= 4) for f in foods]]
    r = aggregate(same_name, skill * 3, typ * 3, specialty * 2, foods, manual_type, manual_specialty,
                  initial_name=initial)
    fill = r.prefill(same_name, tied, uncertain)
    yield check("score/range", domain, z.And(r.score >= -20, r.score <= 22,
                r.matches + r.conflicts <= 7, z.Implies(r.direct, r.matches > 0)))
    yield check("score/automatic-guards", [*domain, fill], z.And(z.Not(tied),
                z.Or(r.conflicts == 0, z.Not(uncertain)), r.matches > z.If(same_name, 1, 0),
                z.Or(same_name, skill == 1, z.And(manual_type, typ == 1),
                     z.And(manual_specialty, specialty == 1), *[f > 0 for f in foods])))
    # The initial score is independent of the name comparison: even positive
    # points for a compatible runner-up must not override a conflicting leader.
    yield check("score/type-initial-agreement", [*domain, fill, typ != 0, initial != 0],
                z.And(typ == 1, initial == 1))
    yield check("score/automatic-single-direct", [*domain, z.Not(tied), skill == 1, r.conflicts == 0,
                z.Or(typ == 0, initial >= 0)], fill)
    # Correct, comparable observations with arbitrary erasures. These predicates
    # describe available evidence, not the result of the matches filter.
    n, k, t, d = z.Bools("readName readSkill readType readSpecialty")
    read_names, read_counts = z.Bools("n1 n2 n3"), z.Bools("c1 c2 c3")
    slots = [food_points(True, x, y, True, 0) for x, y in zip(read_names, read_counts)]
    truth = aggregate(n, skill_points(k, True, True, False), signed(t, True, 3), signed(d, True, 2),
                      slots, manual_type, manual_specialty, initial_name=signed(read_names[0], True, 1))
    expected = z.Sum([z.If(mask, weight, 0) for mask, weight in zip(
        (n, k, t, d, *read_names, *read_counts), (2, 3, 3, 2, 3, 3, 3, 1, 1, 1))])
    yield check("score/clean-masks", [], z.And(truth.score == expected, truth.conflicts == 0,
                (truth.matches > 0) == z.Or(n, k, t, d, *read_names, *read_counts)))
    # Any one positive term suffices for membership, even in a negative total.
    yield check("score/retain-positive-evidence", [*domain, z.Or(same_name, skill > 0, typ > 0,
                specialty > 0, *[f > 0 for f in foods])], r.matches > 0)


def order_checks():
    # Lexicographic order uses the verdict *after* blocking an entire tie.
    a, b, c = [(z.Real(f"score{i}"), z.Int(f"conflicts{i}"), z.Int(f"rank{i}")) for i in range(3)]

    def before(x, y):
        return z.Or(x[0] > y[0], z.And(x[0] == y[0], x[1] < y[1]),
                    z.And(x[0] == y[0], x[1] == y[1], x[2] > y[2]))

    yield check("order/transitive", [before(a, b), before(b, c)], before(a, c))
    yield check("order/exact-tie", [], z.And(z.Not(before(a, b)), z.Not(before(b, a))) ==
                z.And([x == y for x, y in zip(a, b)]))
    # For a group of any size, assign each member its zero-based offset among
    # previous matches or mismatches. Check that each output index has one inverse.
    m, n, pos = z.Ints("matches mismatches pos")
    group = [m >= 0, n >= 0, pos >= 0, pos < m + n]
    blocked = z.Bool("unknownInGroup")
    prefix_m, prefix_n = z.Ints("priorMatches priorMismatches")
    match = z.Bool("match")
    member = [m >= 0, n >= 0, prefix_m >= 0, prefix_n >= 0, prefix_m <= m, prefix_n <= n,
              z.If(match, prefix_m < m, prefix_n < n)]
    index = prefix_m + prefix_n
    def place(is_match, ordinal):
        return z.If(is_match, ordinal, m + ordinal)

    ordinal = z.If(match, prefix_m, prefix_n)
    offset = place(match, ordinal)
    output = z.If(blocked, index, offset)
    yield check("order/arbitrary-group", member,
                z.And(output >= 0, output < m + n, z.Implies(blocked, output == index),
                      z.Implies(z.Not(blocked), (output < m) == match)))
    inverse = z.If(pos < m, pos, pos - m)
    yield check("order/partition-inverse", group,
                z.And(inverse >= 0, inverse < z.If(pos < m, m, n),
                      place(pos < m, inverse) == pos))
    other, other_ordinal = z.Bool("otherMatch"), z.Int("otherOrdinal")
    yield check("order/stable-arbitrary-group",
                [*member, other_ordinal >= 0, other_ordinal < z.If(other, m, n),
                 z.Implies(match == other, ordinal < other_ordinal)],
                (offset < place(other, other_ordinal)) == z.Or(match, z.Not(other)))
