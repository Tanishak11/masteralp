# Phase 18 — SymPy bridge for symbolic-equality math grading.
#
# Reads a JSON spec from stdin:
#   {
#     "studentInput": "<student LaTeX or sympy>",
#     "expectedExpression": "<sympy>",
#     "variables": ["x", "y", ...],
#     "isLatex": true
#   }
#
# Emits one JSON line on stdout:
#   {
#     "equal": bool,
#     "simplifiedDiff": "0" | "x - 2" | null,
#     "studentLatex": "...",
#     "errorMessage": null | "..."
#   }

import sys, json

result = {
    "equal": False,
    "simplifiedDiff": None,
    "studentLatex": None,
    "errorMessage": None,
}

try:
    spec = json.loads(sys.stdin.read() or "{}")
    student_input = spec.get("studentInput", "")
    expected = spec.get("expectedExpression", "")
    variables = spec.get("variables", [])
    is_latex = spec.get("isLatex", True)

    from sympy import simplify, sympify, latex, Symbol  # type: ignore
    from sympy.parsing.latex import parse_latex  # type: ignore

    # Bind variable symbols so sympify resolves them.
    local_dict = {v: Symbol(v) for v in variables if isinstance(v, str)}

    if is_latex:
        try:
            student_expr = parse_latex(student_input)
        except Exception as e:
            # Fall back to sympify if parse_latex chokes (it depends on
            # antlr4 being installed; we install on bootstrap).
            student_expr = sympify(student_input, locals=local_dict)
    else:
        student_expr = sympify(student_input, locals=local_dict)

    expected_expr = sympify(expected, locals=local_dict)

    diff = simplify(student_expr - expected_expr)
    result["equal"] = (diff == 0)
    result["simplifiedDiff"] = str(diff)
    try:
        result["studentLatex"] = latex(student_expr)
    except Exception:
        result["studentLatex"] = None

except Exception as e:
    result["errorMessage"] = type(e).__name__ + ": " + str(e)

sys.stdout.write(json.dumps(result))
