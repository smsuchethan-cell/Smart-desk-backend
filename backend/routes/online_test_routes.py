import secrets

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.db import get_db
from models.online_test import OnlineTest, TestSubmission
from schemas.online_test import FeedbackCreate, OnlineTestCreate, OnlineTestStatus, SubmissionCreate
from utils.auth import require_auth
from utils.document_text import extract_text

router = APIRouter()

MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def _get_test(db: Session, test_id: int) -> OnlineTest:
    test = db.query(OnlineTest).filter(OnlineTest.id == test_id).first()
    if not test:
        raise HTTPException(404, "Test not found")
    return test


def _summary(test: OnlineTest, submission_count: int = 0, average_score: float = None) -> dict:
    return {
        "id":               test.id,
        "code":             test.code,
        "title":            test.title,
        "instructions":     test.instructions,
        "question_count":   len(test.questions),
        "is_open":          test.is_open,
        "created_at":       test.created_at,
        "submission_count": submission_count,
        "average_score":    round(float(average_score), 1) if average_score is not None else None,
    }


# ── Staff ────────────────────────────────────────────────────────────────────
@router.post("/online-tests", dependencies=[Depends(require_auth)])
def create_test(payload: OnlineTestCreate, db: Session = Depends(get_db)):
    test = OnlineTest(
        code         = secrets.token_urlsafe(8),
        title        = payload.title,
        instructions = (payload.instructions or "").strip() or None,
        questions    = [q.model_dump() for q in payload.questions],
        is_open      = True,
    )
    db.add(test)
    db.commit()
    db.refresh(test)
    return _summary(test)


# Only reads the text out; nothing is saved until staff check the questions.
@router.post("/online-tests/read-file", dependencies=[Depends(require_auth)])
def read_question_file(file: UploadFile = File(...)):
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "This file is too large (over 15 MB)")
    try:
        return {"text": extract_text(file.filename, data)}
    except ValueError as err:
        raise HTTPException(400, str(err))


@router.get("/online-tests", dependencies=[Depends(require_auth)])
def list_tests(db: Session = Depends(get_db)):
    stats = {
        test_id: (count, average)
        for test_id, count, average in db.query(
            TestSubmission.test_id, func.count(TestSubmission.id), func.avg(TestSubmission.score)
        ).group_by(TestSubmission.test_id)
    }
    tests = db.query(OnlineTest).order_by(OnlineTest.id.desc()).all()
    return [_summary(t, *stats.get(t.id, (0, None))) for t in tests]


@router.get("/online-tests/{test_id}", dependencies=[Depends(require_auth)])
def get_test_with_results(test_id: int, db: Session = Depends(get_db)):
    test = _get_test(db, test_id)
    submissions = (
        db.query(TestSubmission)
        .filter(TestSubmission.test_id == test_id)
        .order_by(TestSubmission.score.desc(), TestSubmission.submitted_at)
        .all()
    )
    average = sum(s.score for s in submissions) / len(submissions) if submissions else None
    return {
        **_summary(test, len(submissions), average),
        "questions": test.questions,
        "submissions": [
            {
                "id":                  s.id,
                "student_name":        s.student_name,
                "roll_number":         s.roll_number,
                "answers":             s.answers,
                "score":               s.score,
                "total":               s.total,
                "submitted_at":        s.submitted_at,
                "feedback_rating":     s.feedback_rating,
                "feedback_difficulty": s.feedback_difficulty,
                "feedback_comment":    s.feedback_comment,
            }
            for s in submissions
        ],
    }


@router.patch("/online-tests/{test_id}", dependencies=[Depends(require_auth)])
def set_test_status(test_id: int, payload: OnlineTestStatus, db: Session = Depends(get_db)):
    test = _get_test(db, test_id)
    test.is_open = payload.is_open
    db.commit()
    return {"success": True, "is_open": test.is_open}


@router.delete("/online-tests/{test_id}", dependencies=[Depends(require_auth)])
def delete_test(test_id: int, db: Session = Depends(get_db)):
    test = _get_test(db, test_id)
    db.query(TestSubmission).filter(TestSubmission.test_id == test_id).delete()
    db.delete(test)
    db.commit()
    return {"success": True}


# Removing a submission lets that roll number take the test again.
@router.delete("/online-tests/{test_id}/submissions/{submission_id}", dependencies=[Depends(require_auth)])
def delete_submission(test_id: int, submission_id: int, db: Session = Depends(get_db)):
    deleted = (
        db.query(TestSubmission)
        .filter(TestSubmission.id == submission_id, TestSubmission.test_id == test_id)
        .delete()
    )
    if not deleted:
        raise HTTPException(404, "Submission not found")
    db.commit()
    return {"success": True}


# ── Students — public: opened from the shared link, no login ─────────────────
def _get_test_by_code(db: Session, code: str) -> OnlineTest:
    test = db.query(OnlineTest).filter(OnlineTest.code == code).first()
    if not test:
        raise HTTPException(404, "Test not found")
    return test


def _get_submission(db: Session, token: str) -> TestSubmission:
    submission = db.query(TestSubmission).filter(TestSubmission.token == token).first()
    if not submission:
        raise HTTPException(404, "Result not found")
    return submission


def _report(test: OnlineTest, submission: TestSubmission) -> dict:
    return {
        "token":              submission.token,
        "title":              test.title,
        "student_name":       submission.student_name,
        "roll_number":        submission.roll_number,
        "score":              submission.score,
        "total":              submission.total,
        "feedback_submitted": submission.feedback_rating is not None,
        "questions": [
            {**question, "chosen": chosen}
            for question, chosen in zip(test.questions, submission.answers)
        ],
    }


# Must never include the correct answers — students can read this response in
# their browser before submitting.
@router.get("/public-tests/{code}")
def open_test(code: str, db: Session = Depends(get_db)):
    test = _get_test_by_code(db, code)
    return {
        "title":        test.title,
        "instructions": test.instructions,
        "is_open":      test.is_open,
        "questions": [
            {"text": q["text"], "options": q["options"]} for q in test.questions
        ] if test.is_open else [],
    }


@router.post("/public-tests/{code}/submit")
def submit_test(code: str, payload: SubmissionCreate, db: Session = Depends(get_db)):
    test = _get_test_by_code(db, code)
    if not test.is_open:
        raise HTTPException(403, "This test is closed")

    questions, answers = test.questions, payload.answers
    if len(answers) != len(questions) or any(
        a is not None and not 0 <= a < len(q["options"]) for q, a in zip(questions, answers)
    ):
        raise HTTPException(400, "These answers don't match the test — reload the page and try again")

    submission = TestSubmission(
        test_id      = test.id,
        token        = secrets.token_urlsafe(24),
        student_name = payload.student_name,
        roll_number  = payload.roll_number.upper(),
        answers      = answers,
        score        = sum(a == q["correct"] for q, a in zip(questions, answers)),
        total        = len(questions),
    )
    db.add(submission)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This roll number has already submitted this test. Ask your teacher if that wasn't you.")
    db.refresh(submission)
    return _report(test, submission)


@router.get("/test-results/{token}")
def get_result(token: str, db: Session = Depends(get_db)):
    submission = _get_submission(db, token)
    return _report(_get_test(db, submission.test_id), submission)


@router.post("/test-results/{token}/feedback")
def submit_feedback(token: str, payload: FeedbackCreate, db: Session = Depends(get_db)):
    submission = _get_submission(db, token)
    if submission.feedback_rating is not None:
        raise HTTPException(409, "Feedback was already sent for this test")
    submission.feedback_rating = payload.rating
    submission.feedback_difficulty = payload.difficulty
    submission.feedback_comment = (payload.comment or "").strip() or None
    db.commit()
    return {"success": True}
