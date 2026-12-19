from app.study_plan import mastery


def _attempt(accuracy, status="submitted", submitted_at="2026-01-01T00:00:00"):
    return {"status": status, "accuracy": accuracy, "submitted_at": submitted_at}


def test_not_started_without_attempts():
    assert mastery.compute_mastery([]) == ("not_started", 0.0)
    assert mastery.compute_mastery([_attempt(0.9, status="in_progress")]) == ("not_started", 0.0)


def test_learning_below_practicing_threshold():
    level, _ = mastery.compute_mastery([_attempt(0.4)])
    assert level == "learning"


def test_practicing_mid_range():
    level, avg = mastery.compute_mastery([_attempt(0.7), _attempt(0.65)])
    assert level == "practicing"
    assert avg == 0.675


def test_mastered_requires_high_avg_and_2_attempts():
    level, _ = mastery.compute_mastery([_attempt(0.95)])
    assert level == "practicing"  # only 1 attempt
    level, _ = mastery.compute_mastery([_attempt(0.95), _attempt(0.9)])
    assert level == "mastered"


def test_window_uses_last_n_attempts():
    # oldest → newest ordering in the list; the 3 newest are all high scores
    attempts = [_attempt(0.2, submitted_at=f"2026-01-0{i}") for i in range(1, 6)]
    attempts += [_attempt(0.95, submitted_at=f"2026-01-{i:02d}T10:00:00") for i in range(6, 9)]
    level, avg = mastery.compute_mastery(attempts)
    assert level == "mastered"
    assert avg == 0.95


def test_weakest_concepts():
    attempts = [
        {
            "status": "submitted",
            "results": [
                {"correct": False, "question": {"concept": "loops"}},
                {"correct": True, "question": {"concept": "vars"}},
                {"correct": False, "question": {"concept": "loops"}},
            ],
        }
    ]
    assert mastery.weakest_concepts(attempts)[0] == "loops"
