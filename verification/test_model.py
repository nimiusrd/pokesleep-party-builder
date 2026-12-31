import unittest
from unittest.mock import patch

import z3 as z

from verification.model import check, inventory_checks


class ModelTest(unittest.TestCase):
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
