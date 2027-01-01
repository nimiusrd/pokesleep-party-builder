"""Non-vacuous Z3 queries with replayable failures."""
import z3 as z


def check(name, assumptions, property_, timeout_ms=10_000):
    """Check non-vacuity before attempting to refute the claim."""
    solver = z.Solver()
    solver.set(timeout=timeout_ms)
    solver.add(*assumptions)
    premise = solver.check()
    record = {"property": name, "premise": str(premise)}
    if premise == z.sat:
        solver.add(z.Not(property_))
        result = solver.check()
        record["negation"] = str(result)
        if result == z.unsat:
            return {**record, "status": "proved"}
        if result == z.sat:
            model = solver.model()
            record["counterexample"] = {d.name(): str(model[d]) for d in model.decls()}
            record["status"] = "counterexample"
    elif premise == z.unsat:
        record["status"] = "inconsistent"
    if "status" not in record:
        record.update(status="incomplete", reason=solver.reason_unknown())
    record["smt2"] = solver.to_smt2()
    return record


def one_of(value, choices):
    return z.Or([value == choice for choice in choices])
