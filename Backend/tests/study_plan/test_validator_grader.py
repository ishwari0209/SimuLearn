from app.study_plan.ai import grader, validator


def _ctx(**kw):
    base = {
        "level": "beginner",
        "language": "en",
        "daily_minutes": 30,
        "study_days": 5,
        "plan_weeks": 4,
    }
    base.update(kw)
    return base


def _draft(topics):
    return type("Draft", (), {"topics": topics})()


def _topic(title, minutes=60, prereq=None, tasks=None):
    return type(
        "T",
        (),
        {
            "title": title,
            "summary": "s",
            "difficulty": "medium",
            "est_minutes": minutes,
            "key_concepts": ["c1"],
            "prerequisites": prereq or [],
            "source_pages": [1],
            "tasks": tasks
            or [
                type("Task", (), {"type": "read", "title": "t1", "est_minutes": 30})(),
                type("Task", (), {"type": "quiz", "title": "t2", "est_minutes": 30})(),
            ],
        },
    )()


def test_validator_assigns_ids_and_order():
    topics = validator.validate_plan_draft(_draft([_topic("A"), _topic("B")]), _ctx())
    assert [t.order for t in topics] == [0, 1]
    assert all(t.id for t in topics)
    assert all(t.status == "pending" and t.mastery == "not_started" for t in topics)


def test_validator_dedupes_topics():
    topics = validator.validate_plan_draft(
        _draft([_topic("Same"), _topic("same"), _topic("Other")]), _ctx()
    )
    assert len(topics) == 2


def test_validator_resolves_prerequisites_by_title():
    a = _topic("Alpha")
    b = _topic("Beta", prereq=["Alpha"])
    topics = validator.validate_plan_draft(_draft([a, b]), _ctx())
    assert topics[1].prerequisites == [topics[0].id]


def test_validator_drops_dangling_prerequisites():
    topics = validator.validate_plan_draft(_draft([_topic("Solo", prereq=["Nonexistent"])]), _ctx())
    assert topics[0].prerequisites == []


def test_validator_clamps_task_minutes():
    tasks = [
        type("Task", (), {"type": "read", "title": "big", "est_minutes": 9999})(),
        type("Task", (), {"type": "read", "title": "small", "est_minutes": 1})(),
    ]
    topics = validator.validate_plan_draft(_draft([_topic("T", tasks=tasks)]), _ctx())
    mins = [t.est_minutes for t in topics[0].tasks]
    assert all(5 <= m <= 240 for m in mins)


def test_validator_scales_to_time_budget():
    # huge plan vs tiny budget
    tasks = [
        type("Task", (), {"type": "read", "title": f"t{i}", "est_minutes": 240})() for i in range(5)
    ]
    topics = validator.validate_plan_draft(
        _draft([_topic("Big", tasks=tasks)]),
        _ctx(daily_minutes=30, study_days=1, plan_weeks=1),
    )
    total = sum(t.est_minutes for t in topics[0].tasks)
    assert total <= 30 * 1 * 1 * 1.15 + 5 * len(topics[0].tasks)


def test_validator_rejects_empty():
    import pytest

    with pytest.raises(ValueError):
        validator.validate_plan_draft(_draft([]), _ctx())


def test_compute_progress():
    topics = [
        {
            "tasks": [
                {"status": "done", "actual_minutes": 10, "est_minutes": 20},
                {"status": "pending", "actual_minutes": 0, "est_minutes": 20},
            ]
        },
        {"tasks": [{"status": "done", "actual_minutes": 5, "est_minutes": 10}]},
    ]
    p = validator.compute_progress(topics)
    assert p["percent"] == 66.7
    assert p["minutes_done"] == 15
    assert p["minutes_total"] == 50


# ---------------------------------------------------------------- grader ---


def _q(**kw):
    base = {
        "type": "mcq",
        "prompt": "p",
        "options": ["a", "b"],
        "correct": 0,
        "explanation": "because",
    }
    base.update(kw)
    return base


def test_grade_mcq():
    assert grader.grade_objective(_q(), 0) is True
    assert grader.grade_objective(_q(), 1) is False
    assert grader.grade_objective(_q(), "0") is True


def test_grade_multi_select():
    q = _q(type="multi_select", options=["a", "b", "c"], correct=[0, 2])
    assert grader.grade_objective(q, [2, 0]) is True
    assert grader.grade_objective(q, [0]) is False


def test_grade_true_false_string():
    q = _q(type="true_false", correct=True)
    assert grader.grade_objective(q, "true") is True
    assert grader.grade_objective(q, "false") is False


def test_grade_fill_blank_normalized():
    q = _q(type="fill_blank", correct="New  York")
    assert grader.grade_objective(q, "new york") is True


def test_grade_code_output():
    q = _q(type="code_output", correct="42")
    assert grader.grade_objective(q, " 42 ") is True
    assert grader.grade_objective(q, "43") is False


def test_weighted_score_penalties():
    assert grader.weighted_score(1.0, "sure", 0) == 1.0
    assert grader.weighted_score(1.0, "guess", 0) == 0.9
    assert grader.weighted_score(1.0, "sure", 2) == 0.9
    assert grader.weighted_score(0.5, "sure", 1) == 0.475
