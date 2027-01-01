"""Formal checks of OCR evidence, candidate ranking and missing field resolution."""
import argparse
import json
import os
from pathlib import Path

import z3 as z

from verification.completion import field_checks, fixed_slot_width, image_checks, slot_checks
from verification.proof import check, one_of
from verification.robustness import form_checks, limits, margin_checks, source_checks, weight_checks
from verification.scoring import food_checks, order_checks, score_checks, trait_checks
from verification.unlocks import LEVELS, unlock_checks

RANK_BOUND = 5
MATCH, MISMATCH, UNKNOWN = 1, 0, -1
OUTPUT = Path(__file__).parent / "out"


def inventory_checks(omit_eight=False):
    level, base, shown, ribbon = z.Ints("level base shown ribbon")
    grades = z.Ints("skill10 skill25 skill50 skill70 skill80")
    # Generation: a skill is neutral, S, M or L. The base already includes evolution.
    def generate(r):
        bonus = [z.If(level < unlock, 0,
                      z.If(g == 1, 6, z.If(g == 2, 12, z.If(g == 3, 18, 0))))
                 for unlock, g in zip(LEVELS, grades)]
        return base + z.Sum(bonus) + r

    domain = [level >= 1, level <= 100, base > 0, shown > 0,
              one_of(ribbon, [0, 1, 3, 6, 8]), *[one_of(g, range(4)) for g in grades]]
    generated = [*domain, shown == generate(ribbon)]
    # Inference: subtract each unlocked correction from the observation.
    allowed = (0, 1, 3, 6) if omit_eight else (0, 1, 3, 6, 8)
    has_base, has_shown, has_level = z.Bools("has_base has_shown has_level")
    known = z.Bools("known10 known25 known50 known70 known80")
    complete = z.And(has_base, has_shown, has_level, *[
        z.Or(level < lv, flag) for lv, flag in zip(LEVELS, known)
    ])

    def infer(values, mask, ribbon_known, available=True):
        delta = shown - base
        needs = [available]
        for lv, value, present in zip(LEVELS, values, mask):
            delta -= z.If(level >= lv, 6 * value, 0)
            needs.append(z.Implies(level >= lv, present))
        fits = z.And(one_of(delta, allowed), z.Implies(ribbon_known, delta == ribbon))
        return z.If(z.And(needs), z.If(fits, MATCH, MISMATCH), UNKNOWN)

    visible = [True] * 5
    for fixed in (True, False):
        mode = "known" if fixed else "unknown"
        verdict = infer(grades, visible, fixed)
        yield check(f"correct-base/ribbon-{mode}", generated, verdict == MATCH)
        possible = shown == generate(ribbon) if fixed else z.Or([
            shown == generate(r) for r in (0, 1, 3, 6, 8)
        ])
        yield check(f"exact-verdict/ribbon-{mode}", domain,
                    verdict == z.If(possible, MATCH, MISMATCH))

    fixed = z.Bool("ribbon_known")
    partial = infer(grades, known, fixed, z.And(has_base, has_shown, has_level))
    yield check("missing-required-input", [*domain, z.Not(complete)], partial == UNKNOWN)
    yield check("known-required-inputs", [*domain, complete], partial == infer(grades, visible, fixed))
    changed = z.Ints("other10 other25 other50 other70 other80")
    only_locked = [z.Implies(level >= lv, a == b) for lv, a, b in zip(LEVELS, grades, changed)]
    yield check("locked-slots", [*domain, complete, *only_locked, z.Or([a != b for a, b in zip(grades, changed)])],
                partial == infer(changed, visible, fixed))
    for i, lv in enumerate(LEVELS):
        before = z.substitute(generate(ribbon), (level, z.IntVal(lv - 1)))
        yield check(f"unlock-{lv}", [*generated, level == lv, grades[i] > 0],
                    z.And(shown - before == 6 * grades[i], infer(grades, visible, fixed) == MATCH))
    yield check("combined-bonuses", [*generated, level >= 50, *[g == i for i, g in enumerate(grades[:3], 1)],
                                     grades[3] == 0, grades[4] == 0],
                z.And(shown == base + 36 + ribbon, infer(grades, visible, fixed) == MATCH))
    yield check("difference-seven", [*domain, shown == generate(7)], infer(grades, visible, False) == MISMATCH)


def berry_type_checks():
    # Maxima after grouping variants by type. Zero represents no usable type.
    best, second = z.Reals("best second")
    manual, inferred, target = z.Ints("manual inferred target")
    usable, disabled = z.Bools("usable disabled")
    domain = [best <= 1, best >= second, second >= 0, manual >= 0, manual <= 18,
              inferred >= 1, inferred <= 18, target >= 1, target <= 18]
    accepted = z.And(usable, z.Not(disabled), best * 10 >= 9,
                     best - second > z.RealVal("1/1000000000000"))
    selected = z.If(manual > 0, manual, z.If(accepted, inferred, 0))
    delta = z.If(selected == 0, 0, z.If(selected == target, 3, -3))
    yield check("type/manual-once", [*domain, manual > 0], delta == z.If(manual == target, 3, -3))
    yield check("type/hold", [*domain, manual == 0, z.Or(best == second, best * 10 < 9,
                z.Not(usable), disabled)], delta == 0)
    yield check("type/threshold", [*domain, manual == 0, usable, z.Not(disabled),
                best * 10 == 9, second * 10 <= 8], delta == z.If(inferred == target, 3, -3))
    yield check("type/accept-iff", [*domain, manual == 0],
                (delta != 0) == z.And(usable, z.Not(disabled), best >= z.RealVal("0.90"),
                                       second + z.RealVal("1/1000000000000") < best))


def specialty_checks():
    # Generation: four specialties, at most one Berry Finding S, any mask of missing readings.
    kind, level, slot, shown = z.Ints("kind level slot shown")
    has_level, has_b, has_f, conflict = z.Bools("has_level has_b has_f lock_conflict")
    visible = [z.Bool(f"read{lv}") for lv in LEVELS]
    berries = z.If(one_of(kind, [0, 3]), 2, 1)
    food = z.If(one_of(kind, [1, 3]), 2, 1)
    active = z.Or([z.And(slot == i, level >= lv) for i, lv in enumerate(LEVELS)])
    domain = [one_of(kind, range(4)), level >= 1, level <= 100, slot >= -1, slot < len(LEVELS)]
    generated = [*domain, shown == berries + z.If(active, 1, 0)]
    # Observation: no subtraction, subtraction, or both are possible.
    seen = z.And(has_level, z.Or([z.And(flag, slot == i, level >= lv)
                                 for i, (flag, lv) in enumerate(zip(visible, LEVELS))]))
    complete = z.And(has_level, *[z.Or(level < lv, flag) for flag, lv in zip(visible, LEVELS)])

    def feasible(b):
        return z.And(has_b, z.Not(conflict), z.Or(z.And(z.Not(seen), shown == b),
                     z.And(z.Or(seen, z.Not(complete)), shown - 1 == b)))

    hold = z.Not(z.Or(feasible(1), feasible(2)))
    pairs = [(2, 1), (1, 2), (1, 1), (2, 2)]
    candidates = [z.And(z.Or(hold, feasible(b)), z.Or(z.Not(has_f), food == f)) for b, f in pairs]
    yield check("specialty/retain-truth", generated,
                z.And([z.Implies(kind == i, c) for i, c in enumerate(candidates)]))
    yield check("specialty/unique-complete", [*generated, complete, has_b, has_f, z.Not(conflict)],
                z.And([c == (kind == i) for i, c in enumerate(candidates)]))
    yield check("specialty/unknown-bonus-two", [*domain, shown == 2, has_b, z.Not(conflict),
                z.Not(seen), z.Not(complete)], z.And(feasible(1), feasible(2)))
    impossible = z.Or(z.And(shown == 1, seen), z.And(shown == 3, complete, z.Not(seen)))
    yield check("specialty/hold-only-berries", [*domain, z.Or(conflict, impossible, z.Not(has_b))],
                z.And(hold, *[c == z.Or(z.Not(has_f), f == food) for c, (_, f) in zip(candidates, pairs)]))
    for i, lv in enumerate(LEVELS):
        yield check(f"specialty/unlock-{lv}", [*generated, slot == i, level >= lv - 1, level <= lv + 1,
                    has_b, complete, z.Not(conflict)],
                    z.And(feasible(berries), z.Not(feasible(3 - berries)), seen == (level >= lv)))


def ranking_checks():
    # Symbolic sorted prefix of length 0..RANK_BOUND. Each input index is a distinct identity.
    ids = range(RANK_BOUND)
    n = z.Int("length")
    score = [z.Real(f"score{i}") for i in ids]
    conflicts = [z.Int(f"conflicts{i}") for i in ids]
    verdict = [z.Int(f"verdict{i}") for i in ids]
    pairs = [(i, j) for i in ids for j in ids if i < j]
    domain = [n >= 0, n <= RANK_BOUND, *[c >= 0 for c in conflicts],
              *[one_of(v, [MATCH, MISMATCH, UNKNOWN]) for v in verdict]]
    for i, j in pairs:
        domain.append(z.Or(score[i] > score[j], z.And(score[i] == score[j], conflicts[i] <= conflicts[j])))

    def tied(i, j):
        return z.And(score[i] == score[j], conflicts[i] == conflicts[j])

    def member(i, j):
        return z.And(j < n, tied(i, j))

    def number(terms):
        return z.Sum([z.If(term, 1, 0) for term in terms])

    # Encode a partition by the number of preceding members, not pairwise ordering axioms.
    pos = []
    for i in ids:
        start = i - number(member(i, j) for j in range(i))
        blocked = z.Or([z.And(member(i, j), verdict[j] == UNKNOWN) for j in ids])
        preceding = number(z.And(member(i, j), verdict[j] == verdict[i]) for j in range(i))
        matches = number(z.And(member(i, j), verdict[j] == MATCH) for j in ids)
        pos.append(z.If(z.Or(i >= n, blocked), i,
                        start + preceding + z.If(verdict[i] == MATCH, 0, matches)))

    yield check("permutation", domain, z.And(z.Distinct(pos), *[
        z.Implies(i < n, z.And(pos[i] >= 0, pos[i] < n)) for i in ids]))
    yield check("different-priorities", domain, z.And([
        z.Implies(z.And(j < n, z.Not(tied(i, j))), pos[i] < pos[j]) for i, j in pairs]))
    yield check("unknown-freezes-whole-tie", domain, z.And([
        z.Implies(z.And(i < n, j < n, tied(i, j), verdict[j] == UNKNOWN), pos[i] == i)
        for i in ids for j in ids]))
    yield check("stable-match-first", domain, z.And([
        z.Implies(z.And(j < n, tied(i, j), *[
            z.Implies(member(i, k), verdict[k] != UNKNOWN) for k in ids]),
            (pos[i] < pos[j]) == (verdict[i] >= verdict[j]))
        for i, j in pairs]))


def build_report(omit_eight=False):
    width = fixed_slot_width()
    checks = [
        *inventory_checks(omit_eight), *berry_type_checks(), *specialty_checks(), *unlock_checks(),
        *field_checks(), *slot_checks(width), *image_checks(), *food_checks(width), *trait_checks(),
        *score_checks(), *ranking_checks(), *order_checks(), *source_checks(width),
        *margin_checks(), *form_checks(), *weight_checks(),
    ]
    return {"z3": z.get_version_string(), "rankBound": RANK_BOUND, "fixedSlotWidth": width,
            "omitEight": omit_eight, "checks": checks, "limits": list(limits())}


def failures(report):
    return [c for c in report["checks"] if c["status"] != "proved"] + [
        c for c in report["limits"] if c["status"] != "counterexample"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--omit-eight", action="store_true", help="inject a test fault into the inference model")
    args = parser.parse_args()
    report = build_report(args.omit_eight)
    checks, examples = report["checks"], report["limits"]
    failed = failures(report)
    OUTPUT.mkdir(exist_ok=True)
    (OUTPUT / "model.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    proved = sum(c["status"] == "proved" for c in checks)
    reproduced = sum(c["status"] == "counterexample" for c in examples)
    summary = (f"## OCRの欠損時の導出と種族推定のZ3検査（{report['z3']}）\n\n"
               f"前提が SAT、反例が UNSAT の性質は {proved} / {len(checks)} 件。"
               f"保証できない主張の反例を {reproduced} / {len(examples)} 件再現。\n\n"
               f"固定食材枠は最大{report['fixedSlotWidth']}候補。順位は0〜{RANK_BOUND}件の列と"
               "任意長の同順位群の分割を検査。前提と数式は docs/ocr-derivation.md を参照。\n")
    for case in failed:
        summary += f"\n- {case['property']} — {case['status']}\n"
        print(json.dumps({k: v for k, v in case.items() if k != "smt2"}))
    print(summary)
    if path := os.getenv("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as f:
            f.write(summary)
    return int(bool(failed))


if __name__ == "__main__":
    raise SystemExit(main())
