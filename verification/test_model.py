import unittest
from unittest.mock import patch

import z3 as z

from verification.completion import resolve_slot, slot_checks
from verification.model import failures, inventory_checks
from verification.proof import check
from verification.robustness import limits
from verification.scoring import food_checks, food_points


class ModelTest(unittest.TestCase):
    def test_limits_are_replayable_and_separate_from_proofs(self):
        examples = list(limits())
        self.assertEqual({c["property"] for c in examples}, {
            "limit/always-retained", "limit/correct-implies-unique",
            "limit/image-requires-unique-quantity", "limit/one-error-never-misleads",
            "limit/weights-optimal-for-every-sample",
        })
        self.assertEqual(failures({"checks": [], "limits": examples}), [])
        error = next(c for c in examples if c["property"] == "limit/one-error-never-misleads")
        self.assertEqual(error["counterexample"], {"readType": "False", "regionalFood": "True"})
        for example in examples:
            solver = z.Solver()
            solver.from_string(example["smt2"])
            self.assertEqual(solver.check(), z.sat)
        for status in ("proved", "incomplete", "inconsistent"):
            self.assertTrue(failures({"checks": [], "limits": [{"status": status}]}))
        self.assertTrue(failures({"checks": examples, "limits": []}))

    def test_type_weight_five_replays_the_wooper_fixture(self):
        # Match derivation.test.ts without depending on which witness Z3 prints.
        case = next(c for c in limits() if c["property"] == "limit/weights-optimal-for-every-sample")
        solver = z.Solver()
        solver.from_string(case["smt2"])
        weight, cocoa = z.Int("alternativeTypeWeight"), z.Bool("regionalFood")
        self.assertEqual(solver.check(weight == 5, cocoa), z.sat)
        self.assertEqual(solver.check(weight == 3, cocoa), z.unsat)
        self.assertEqual(solver.check(weight == 5, z.Not(cocoa)), z.unsat)

    def test_refutes_filling_first_row_when_two_counts_agree(self):
        def unsafe(counts, name, count, custom, hold, image):
            n, c = resolve_slot(counts, name, count, custom, hold, image)
            return z.If(z.And(n == 0, counts[0] == count), 1, n), c

        with patch("verification.completion.resolve_slot", unsafe):
            case = next(c for c in slot_checks(2) if c["property"] == "slot/no-ambiguous-fill")
        self.assertEqual(case["status"], "counterexample")
        witness = case["counterexample"]
        self.assertEqual(witness["q1"], witness["q2"])

    def test_rejects_double_counting_an_image_and_quantity(self):
        def duplicate(fixed, name, count, same, weak):
            extra = z.If(z.And(fixed, count, z.Not(name), weak > 0), 1, 0)
            return food_points(fixed, name, count, same, weak) + extra

        with patch("verification.scoring.food_points", duplicate):
            case = next(c for c in food_checks(2) if c["property"] == "score/slot-once")
        self.assertEqual(case["status"], "counterexample")

    def test_missing_ribbon_eight_produces_replayable_counterexample(self):
        result = next(inventory_checks(omit_eight=True))
        self.assertEqual(result["status"], "counterexample")
        self.assertEqual(result["counterexample"]["ribbon"], "8")
        solver = z.Solver()
        solver.from_string(result["smt2"])
        self.assertEqual(solver.check(), z.sat)

    def test_inconsistent_premise_cannot_pass(self):
        result = check("contradiction", [False], True)
        self.assertEqual(result["status"], "inconsistent")
        self.assertNotIn("negation", result)

    def test_unknown_at_either_stage_cannot_pass(self):
        for answers in ([z.unknown], [z.sat, z.unknown]):
            with patch.object(z.Solver, "check", side_effect=answers):
                result = check("timeout", [True], True)
                self.assertEqual(result["status"], "incomplete")
