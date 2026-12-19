from app.study_plan.ai import question_gen
from app.study_plan.ai.question_gen import AIQuestion, normalize_question


def _raw(**kw):
    base = {
        "type": "mcq", "prompt": "Q?", "options": ["a", "b", "c"], "correct_json": "1",
        "pairs": [], "code": "", "difficulty": "medium", "concept": "c",
        "explanation": "", "hint1": "", "hint2": "",
    }
    base.update(kw)
    return AIQuestion(**base)


def test_mcq_valid():
    q = normalize_question(_raw(), "t1")
    assert q["type"] == "mcq" and q["correct"] == 1 and len(q["options"]) == 3


def test_mcq_rejects_out_of_range_correct():
    assert normalize_question(_raw(correct_json="5"), "t1") is None


def test_mcq_rejects_duplicate_options():
    assert normalize_question(_raw(options=["a", "a", "b"]), "t1") is None


def test_multi_select_normalizes_indices():
    q = normalize_question(_raw(type="multi_select", correct_json="[2, 0]"), "t1")
    assert q["correct"] == [0, 2]


def test_true_false():
    q = normalize_question(_raw(type="true_false", options=[], correct_json="true"), "t1")
    assert q["correct"] is True and q["options"] == ["True", "False"]


def test_fill_blank_requires_answer():
    assert normalize_question(
        _raw(type="fill_blank", options=[], correct_json="\"\""), "t1"
    ) is None
    q = normalize_question(_raw(type="fill_blank", options=[], correct_json="\"Paris\""), "t1")
    assert q["correct"] == "Paris"


def test_match_requires_pairs():
    assert normalize_question(_raw(type="match", options=[], correct_json="{}"), "t1") is None
    q = normalize_question(
        _raw(
            type="match",
            options=[],
            pairs=[{"left": "a", "right": "1"}, {"left": "b", "right": "2"}],
            correct_json='{"a": "1", "b": "2"}',
        ),
        "t1",
    )
    assert q["type"] == "match"


def test_unknown_type_rejected():
    assert normalize_question(_raw(type="essay"), "t1") is None


def test_public_question_strips_answers():
    q = normalize_question(_raw(), "t1")
    pub = question_gen.to_public_question(q)
    assert "correct" not in pub and "options" in pub
