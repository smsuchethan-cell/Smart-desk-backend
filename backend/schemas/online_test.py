from pydantic import BaseModel, Field, StringConstraints, model_validator
from typing import Annotated, List, Literal, Optional


def _text(max_length: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)]


class QuestionCreate(BaseModel):
    text:    _text(2000)
    options: List[_text(500)] = Field(min_length=2, max_length=6)
    correct: int = Field(ge=0)

    @model_validator(mode="after")
    def check_options(self):
        if self.correct >= len(self.options):
            raise ValueError("The correct answer must be one of the options")
        if len(set(self.options)) != len(self.options):
            raise ValueError("Options must be different from each other")
        return self


class OnlineTestCreate(BaseModel):
    title:        _text(255)
    instructions: Optional[str] = Field(default=None, max_length=5000)
    questions:    List[QuestionCreate] = Field(min_length=1, max_length=100)


class OnlineTestStatus(BaseModel):
    is_open: bool


class SubmissionCreate(BaseModel):
    student_name: _text(255)
    roll_number:  _text(50)
    answers:      List[Optional[int]] = Field(max_length=100)


class FeedbackCreate(BaseModel):
    rating:     int = Field(ge=1, le=5)
    difficulty: Literal["Too easy", "Just right", "Too hard"]
    comment:    Optional[str] = Field(default=None, max_length=2000)
