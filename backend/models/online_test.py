from sqlalchemy import Boolean, Column, ForeignKey, Integer, JSON, String, Text, TIMESTAMP, UniqueConstraint
from datetime import datetime, timezone
from database.db import Base


class OnlineTest(Base):
    __tablename__ = "online_tests"

    id           = Column(Integer, primary_key=True, index=True)
    code         = Column(String(32), unique=True, nullable=False, index=True)  # goes in the student link
    title        = Column(String(255), nullable=False)
    instructions = Column(Text)
    # [{"text": str, "options": [str, ...], "correct": int}, ...]
    # Never edited after creation, so submitted answers always line up with it.
    questions    = Column(JSON, nullable=False)
    is_open      = Column(Boolean, nullable=False, default=True)
    created_at   = Column(TIMESTAMP, default=lambda: datetime.now(timezone.utc))


class TestSubmission(Base):
    __tablename__ = "online_test_submissions"
    __table_args__ = (UniqueConstraint("test_id", "roll_number", name="uq_test_roll_number"),)

    id           = Column(Integer, primary_key=True, index=True)
    test_id      = Column(Integer, ForeignKey("online_tests.id", ondelete="CASCADE"), nullable=False, index=True)
    token        = Column(String(64), unique=True, nullable=False, index=True)  # lets the student reopen their report
    student_name = Column(String(255), nullable=False)
    roll_number  = Column(String(50), nullable=False)
    answers      = Column(JSON, nullable=False)  # chosen option index per question, null if skipped
    score        = Column(Integer, nullable=False)
    total        = Column(Integer, nullable=False)
    submitted_at = Column(TIMESTAMP, default=lambda: datetime.now(timezone.utc))

    feedback_rating     = Column(Integer)
    feedback_difficulty = Column(String(20))
    feedback_comment    = Column(Text)
