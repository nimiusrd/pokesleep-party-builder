"""Lock bounds, effective bonuses and inverse berry estimation."""
import z3 as z

from verification.proof import check, one_of

LEVELS = (10, 25, 50, 70, 80)


def bounds(level, locks):
    # 0 is an unread level. Lock codes are +1 open, -1 locked, 0 unread.
    low, high = z.If(level == 0, 1, level), z.If(level == 0, 100, level)
    for u, lock in zip(LEVELS, locks):
        low = z.If(z.And(lock == 1, low < u), u, low)
        high = z.If(z.And(lock == -1, high >= u), u - 1, high)
    return low, high


def unlock_checks():
    level, actual = z.Ints("level actual")
    locks = [z.Int(f"lock{u}") for u in LEVELS]
    domain = [level >= 0, level <= 100, *[one_of(k, (-1, 0, 1)) for k in locks]]
    low, high = bounds(level, locks)

    def compatible(lv):
        return z.And(z.Or(level == 0, level == lv), *[
            z.Or(lock == 0, (lock == 1) == (lv >= u))
            for u, lock in zip(LEVELS, locks)])

    observed = [*domain, actual >= 1, actual <= 100]
    yield check("level/exact-interval", observed,
                z.And(low <= actual, actual <= high) == compatible(actual))
    yield check("level/empty-iff-conflict", domain,
                (low > high) == z.Not(z.Or([compatible(lv) for lv in range(1, 101)])))

    # Compare the subtraction algorithm to all possible stages independently.
    # Known Lv overrides locks for inventory only.
    grades = [z.Int(f"grade{u}") for u in LEVELS]  # -1 unread, 0 other, 1..3 S/M/L
    inventory = [*domain, *[z.And(g >= -1, g <= 3) for g in grades]]
    lo, hi = z.If(level > 0, level, low), z.If(level > 0, level, high)
    usable = z.And(lo <= hi, z.Or(lo > 1, hi < 100), *[
        z.Or(hi < u, g == 0, z.And(g > 0, lo >= u)) for u, g in zip(LEVELS, grades)])
    subtract = z.Sum([z.If(hi >= u, g * 6, 0) for u, g in zip(LEVELS, grades)])
    stages = [(compatible(lv), z.And([g >= 0 for g in grades[:i]]),
               z.Sum([g * 6 for g in grades[:i]])) for i, lv in enumerate((1, *LEVELS))]
    possible = z.Or([ok for ok, _, _ in stages])
    known = z.And([z.Implies(ok, read) for ok, read, _ in stages])
    invariant = z.And([z.Implies(z.And(a, b), x == y)
                       for i, (a, _, x) in enumerate(stages) for b, _, y in stages[i + 1:]])
    yield check("inventory/unknown-level-exact", [*inventory, level == 0],
                usable == z.And(z.Or([k != 0 for k in locks]), possible, known, invariant))
    yield check("inventory/unknown-level-amount", [*inventory, level == 0, usable],
                z.And([z.Implies(ok, subtract == amount) for ok, _, amount in stages]))
    yield check("inventory/known-level-overrides-locks", [*inventory, level > 0],
                z.And(usable == z.And([z.Or(level < u, g >= 0) for u, g in zip(LEVELS, grades)]),
                      z.Implies(usable, subtract == z.Sum([
                          z.If(level >= u, 6 * g, 0) for u, g in zip(LEVELS, grades)]))))

    # A confirmed active skill wins even if another potentially open slot is unread.
    slot, kind, displayed = z.Ints("berrySlot kind displayed")
    read = [z.Bool(f"read{u}") for u in LEVELS]
    active = z.Or([z.And(low >= u, read[i], slot == i) for i, u in enumerate(LEVELS)])
    uncertain = z.Or([z.And(high >= u, z.Or(z.Not(read[i]), slot == i))
                      for i, u in enumerate(LEVELS)])
    certain = z.And(low <= high, z.Or(active, z.Not(uncertain)))
    truth = z.Or([z.And(actual >= u, slot == i) for i, u in enumerate(LEVELS)])
    base = z.If(one_of(kind, [0, 3]), 2, 1)
    # -1 explicitly cleared, 0 unread. An unset specialty has kind -1.
    estimate = z.If(z.And(displayed == 0, kind >= 0, certain), base + z.If(active, 1, 0), displayed)
    berries = [*observed, slot >= -1, slot < len(LEVELS), kind >= -1, kind < 4,
               displayed >= -1, displayed <= 3]
    yield check("berry/inverse-correct", [*berries, compatible(actual), estimate != displayed],
                z.And(estimate == base + z.If(truth, 1, 0), estimate >= 1, estimate <= 3))
    yield check("berry/hold-or-preserve", [*berries, z.Or(displayed != 0, kind < 0, low > high,
                z.And(uncertain, z.Not(active)))], estimate == displayed)
    yield check("berry/inverse-complete", [*berries, compatible(actual), displayed == 0, kind >= 0,
                z.And([z.Implies(high >= u, read[i]) for i, u in enumerate(LEVELS)]),
                z.Or(slot == -1, *[z.And(slot == i, z.Or(low >= u, high < u))
                                  for i, u in enumerate(LEVELS)])], estimate > 0)
    # Confirm forward inference still retains the truth with partial lock observations.
    shown = base + z.If(truth, 1, 0)
    feasible = z.Or(z.And(z.Not(active), shown == base),
                    z.And(z.Or(active, z.Not(certain)), shown - 1 == base))
    yield check("berry/retain-with-locks", [*berries, kind >= 0, compatible(actual)], feasible)
