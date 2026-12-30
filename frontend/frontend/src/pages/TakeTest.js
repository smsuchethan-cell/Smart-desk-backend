import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { openPublicTest, submitPublicTest, getTestResult, submitTestFeedback } from "../api";
import AnswerReport from "../components/AnswerReport";
import schoolTheme from "../themes/school";
import toast from "react-hot-toast";

const DIFFICULTIES = ["Too easy", "Just right", "Too hard"];
const EMPTY = { name: "", roll: "", started: false, answers: {}, token: null };

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

// Progress is kept for this browser tab only, so an accidental refresh loses
// nothing but the next student on a shared computer starts clean.
const loadProgress = (key) => {
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(key)) }; } catch { return EMPTY; }
};

function Shell({ children }) {
  return (
    <div style={{ ...schoolTheme, background: "var(--bg)", color: "var(--text)", minHeight: "100vh" }}>
      <div className="fade-in" style={{ maxWidth: 680, margin: "0 auto", padding: "24px 16px" }}>{children}</div>
    </div>
  );
}

function Message({ icon, title, text, children }) {
  return (
    <Shell>
      <div className="card" style={{ textAlign: "center" }}>
        <div style={{ fontSize: 40 }}>{icon}</div>
        <h1 style={{ fontSize: 20 }}>{title}</h1>
        <p style={{ color: "var(--muted)" }}>{text}</p>
        {children}
      </div>
    </Shell>
  );
}

function FeedbackForm({ token, onDone }) {
  const [rating, setRating] = useState(0);
  const [difficulty, setDifficulty] = useState("");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!rating || !difficulty) {
      toast.error("Please choose a rating and a difficulty");
      return;
    }
    setSaving(true);
    try {
      await submitTestFeedback(token, { rating, difficulty, comment });
      onDone();
    } catch (err) {
      if (err?.response?.status === 409) { onDone(); return; }
      toast.error(errorText(err, "Couldn't send your feedback — please try again"));
      setSaving(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2 style={{ fontSize: 18, marginBottom: 16 }}>💬 Your feedback</h2>
      <div className="form-group">
        <span className="form-label">How was this test?</span>
        <div style={{ display: "flex", gap: 4 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" onClick={() => setRating(n)}
              aria-label={`${n} out of 5`} aria-pressed={rating === n}
              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 32, lineHeight: 1, padding: 4, color: n <= rating ? "var(--warning)" : "var(--border)" }}>
              ★
            </button>
          ))}
        </div>
      </div>
      <div className="form-group">
        <span className="form-label">How difficult was it?</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {DIFFICULTIES.map(d => (
            <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}
              className={`btn btn-sm ${difficulty === d ? "btn-primary" : "btn-ghost"}`}>{d}</button>
          ))}
        </div>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="feedback-comment">Anything else? (optional)</label>
        <textarea id="feedback-comment" className="form-textarea" maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} />
      </div>
      <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Sending…" : "Send feedback"}</button>
    </form>
  );
}

function TestRunner({ code }) {
  const storageKey = `smartdesk_test_${code}`;
  const [progress, setProgress] = useState(() => loadProgress(storageKey));
  const [test, setTest] = useState(null);
  const [report, setReport] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const { name, roll, started, answers, token } = progress;
  const update = (patch) => setProgress(p => ({ ...p, ...patch }));

  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(progress)); } catch { /* storage blocked — test still works */ }
  }, [storageKey, progress]);

  useEffect(() => {
    if (report) return undefined;
    let cancelled = false;
    setLoadError(null);
    const request = token
      ? getTestResult(token).then(r => { if (!cancelled) setReport(r.data); })
      : openPublicTest(code).then(r => { if (!cancelled) setTest(r.data); });
    request.catch(err => {
      if (cancelled) return;
      setLoadError(err?.response?.status === 404 ? "missing" : "network");
    });
    return () => { cancelled = true; };
  }, [code, token, report, attempt]);

  const start = (e) => {
    e.preventDefault();
    if (!name.trim() || !roll.trim()) {
      toast.error("Enter your name and roll number");
      return;
    }
    update({ started: true });
    window.scrollTo(0, 0);
  };

  const submit = async (e) => {
    e.preventDefault();
    const list = test.questions.map((_, i) => answers[i] ?? null);
    const skipped = list.filter(a => a === null).length;
    const warning = skipped ? `You haven't answered ${skipped} question${skipped > 1 ? "s" : ""}. ` : "";
    if (!window.confirm(`${warning}Submit your test? You can't change your answers afterwards.`)) return;

    setSubmitting(true);
    try {
      const { data } = await submitPublicTest(code, { student_name: name, roll_number: roll, answers: list });
      setReport(data);
      update({ token: data.token });
      window.scrollTo(0, 0);
    } catch (err) {
      toast.error(errorText(err, "Couldn't submit — your answers are still here, please try again"), { duration: 7000 });
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setReport(null);
    setTest(null);
    setProgress(EMPTY);
  };

  if (report) {
    const percent = Math.round((report.score / report.total) * 100);
    return (
      <Shell>
        <div className="card" style={{ textAlign: "center", marginBottom: 20 }}>
          <p style={{ color: "var(--muted)" }}>{report.title}</p>
          <div style={{ fontSize: 44, fontWeight: 800, color: "var(--accent)" }}>{report.score} / {report.total}</div>
          <p style={{ fontWeight: 600 }}>{percent}%</p>
          <p style={{ color: "var(--muted)" }}>{report.student_name} · {report.roll_number}</p>
        </div>
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, marginBottom: 16 }}>📋 Your report</h2>
          <AnswerReport questions={report.questions} />
        </div>
        {report.feedback_submitted ? (
          <div className="card" style={{ textAlign: "center" }}>
            <h2 style={{ fontSize: 18 }}>🎉 Thank you for your feedback!</h2>
            <p style={{ color: "var(--muted)", marginBottom: 12 }}>You're all done and can close this page.</p>
            <button className="btn btn-ghost btn-sm" onClick={reset}>Another student will use this device</button>
          </div>
        ) : (
          <FeedbackForm token={report.token} onDone={() => setReport(r => ({ ...r, feedback_submitted: true }))} />
        )}
      </Shell>
    );
  }

  if (loadError === "missing") {
    return token
      ? <Message icon="🔄" title="This result is no longer available" text="Your teacher may have removed it so you can retake the test.">
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={reset}>Open the test</button>
        </Message>
      : <Message icon="❌" title="Test not found" text="Check the link with your teacher." />;
  }
  if (loadError) {
    return (
      <Message icon="📡" title="Couldn't load the test" text="Check your internet connection and try again.">
        <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setAttempt(n => n + 1)}>Try again</button>
      </Message>
    );
  }
  if (!test) return <Message icon="⏳" title="Loading…" text="This can take up to a minute the first time." />;
  if (!test.is_open) return <Message icon="🔒" title={test.title} text="This test is closed." />;

  if (!started) {
    return (
      <Shell>
        <form className="card" onSubmit={start}>
          <h1 style={{ fontSize: 22, marginBottom: 4 }}>📝 {test.title}</h1>
          <p style={{ color: "var(--muted)", marginBottom: 16 }}>
            {test.questions.length} question{test.questions.length > 1 ? "s" : ""} · you'll see your result after you submit
          </p>
          {test.instructions && <p style={{ whiteSpace: "pre-wrap", marginBottom: 16 }}>{test.instructions}</p>}
          <div className="form-group">
            <label className="form-label" htmlFor="student-name">Your name</label>
            <input id="student-name" className="form-input" maxLength={255} value={name} onChange={e => update({ name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="student-roll">Roll number</label>
            <input id="student-roll" className="form-input" maxLength={50} value={roll} onChange={e => update({ roll: e.target.value })} />
          </div>
          <button className="btn btn-primary" type="submit">Start test</button>
        </form>
      </Shell>
    );
  }

  const answered = Object.keys(answers).length;
  return (
    <Shell>
      <form onSubmit={submit}>
        <h1 style={{ fontSize: 22 }}>{test.title}</h1>
        <p style={{ color: "var(--muted)", marginBottom: 16 }}>
          {name} · {roll}{" "}
          <button type="button" onClick={() => update({ started: false })}
            style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", font: "inherit" }}>Change</button>
        </p>
        {test.questions.map((q, i) => (
          <fieldset key={i} className="card" style={{ marginBottom: 16, minWidth: 0 }}>
            <legend style={{ float: "left", width: "100%", fontWeight: 600, marginBottom: 12, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {i + 1}. {q.text}
            </legend>
            <div style={{ clear: "both" }}>
              {q.options.map((option, j) => (
                <label key={j} style={{
                  display: "flex", alignItems: "flex-start", gap: 10, padding: "12px 14px", marginBottom: 8, cursor: "pointer",
                  borderRadius: "var(--radius)", overflowWrap: "anywhere",
                  border: `1px solid ${answers[i] === j ? "var(--accent)" : "var(--border)"}`,
                  background: answers[i] === j ? "var(--surface2)" : "transparent",
                }}>
                  <input type="radio" name={`question-${i}`} checked={answers[i] === j} style={{ marginTop: 5 }}
                    onChange={() => update({ answers: { ...answers, [i]: j } })} />
                  <span style={{ minWidth: 0 }}>{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <span style={{ color: "var(--muted)" }}>{answered} of {test.questions.length} answered</span>
          <button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? "Submitting…" : "Submit test"}</button>
        </div>
      </form>
    </Shell>
  );
}

// Public page students open from the shared link — no login, no staff nav.
export default function TakeTest() {
  const { code } = useParams();
  return <TestRunner key={code} code={code} />;
}
