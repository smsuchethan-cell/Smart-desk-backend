import React, { useEffect, useMemo, useState } from "react";
import {
  getOnlineTests, getOnlineTest, createOnlineTest, readQuestionFile, setOnlineTestOpen, deleteOnlineTest, deleteTestSubmission,
} from "../api";
import AnswerReport from "../components/AnswerReport";
import { IMPORT_EXAMPLE, parseTests } from "../utils/parseTests";
import toast from "react-hot-toast";

const MAX_OPTIONS = 6;
const newQuestion = () => ({ text: "", options: ["", "", "", ""], correct: null });
const newTest = () => ({ title: "", instructions: "", questions: [newQuestion()] });
const testLink = (code) => `${window.location.origin}/test/${code}`;

// The API sends UTC times without a timezone marker.
const formatTime = (value) => value
  ? new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
  : "—";

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

async function copyLink(code) {
  const link = testLink(code);
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Link copied — send it to your students");
  } catch {
    window.prompt("Copy this link:", link);
  }
}

// Returns the cleaned-up test, or a message saying what still needs fixing.
function validate(form) {
  if (!form.title.trim()) return { error: "Give the test a title" };
  const questions = [];
  for (let i = 0; i < form.questions.length; i++) {
    const q = form.questions[i];
    const options = q.options.map(o => o.trim());
    const filled = options.filter(Boolean);
    if (!q.text.trim()) return { error: `Question ${i + 1}: type the question` };
    if (filled.length < 2) return { error: `Question ${i + 1}: add at least 2 options` };
    if (new Set(filled).size !== filled.length) return { error: `Question ${i + 1}: two options are the same` };
    if (q.correct === null || !options[q.correct]) return { error: `Question ${i + 1}: mark the correct answer` };
    // Blank options are dropped, so look the correct one up again by its text.
    questions.push({ text: q.text.trim(), options: filled, correct: filled.indexOf(options[q.correct]) });
  }
  return { data: { title: form.title.trim(), instructions: form.instructions.trim(), questions } };
}

function TestForm({ initial, onCancel, onCreated }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);

  const setQuestion = (index, patch) => setForm(f => ({
    ...f, questions: f.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
  }));
  const removeOption = (index, q, j) => setQuestion(index, {
    options: q.options.filter((_, k) => k !== j),
    correct: q.correct === j ? null : q.correct > j ? q.correct - 1 : q.correct,
  });

  const submit = async (e) => {
    e.preventDefault();
    const { error, data } = validate(form);
    if (error) { toast.error(error); return; }
    setSaving(true);
    try {
      const response = await createOnlineTest(data);
      toast.success("Test created");
      onCreated(response.data);
    } catch (err) {
      toast.error(errorText(err, "Couldn't create the test — please try again"));
      setSaving(false);
    }
  };

  return (
    <form className="page fade-in" onSubmit={submit}>
      <h2 style={{ marginBottom: 20 }}>📝 New test</h2>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="form-group">
          <label className="form-label" htmlFor="test-title">Title</label>
          <input id="test-title" className="form-input" maxLength={255} placeholder="e.g. Subject name — Unit 1"
            value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="test-instructions">Instructions for students (optional)</label>
          <textarea id="test-instructions" className="form-textarea" maxLength={5000}
            value={form.instructions} onChange={e => setForm(f => ({ ...f, instructions: e.target.value }))} />
        </div>
      </div>

      {form.questions.map((q, i) => (
        <div key={i} className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <label htmlFor={`question-${i}`} style={{ fontWeight: 700 }}>Question {i + 1}</label>
            {form.questions.length > 1 && (
              <button type="button" className="btn btn-danger btn-sm"
                onClick={() => setForm(f => ({ ...f, questions: f.questions.filter((_, k) => k !== i) }))}>Remove</button>
            )}
          </div>
          <textarea id={`question-${i}`} className="form-textarea" style={{ minHeight: 60, marginBottom: 12 }} maxLength={2000}
            placeholder="Type the question" value={q.text} onChange={e => setQuestion(i, { text: e.target.value })} />
          <p className="form-label" style={{ marginBottom: 8 }}>Options — select the circle next to the correct answer</p>
          {q.options.map((option, j) => (
            <div key={j} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <input type="radio" name={`correct-${i}`} checked={q.correct === j} onChange={() => setQuestion(i, { correct: j })}
                aria-label={`Question ${i + 1}: option ${j + 1} is correct`} />
              <input className="form-input" maxLength={500} placeholder={`Option ${j + 1}`} aria-label={`Question ${i + 1}: option ${j + 1}`}
                value={option} onChange={e => setQuestion(i, { options: q.options.map((o, k) => (k === j ? e.target.value : o)) })} />
              {q.options.length > 2 && (
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Question ${i + 1}: remove option ${j + 1}`}
                  onClick={() => removeOption(i, q, j)}>✕</button>
              )}
            </div>
          ))}
          {q.options.length < MAX_OPTIONS && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuestion(i, { options: [...q.options, ""] })}>+ Option</button>
          )}
        </div>
      ))}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-ghost" disabled={form.questions.length >= 100}
          onClick={() => setForm(f => ({ ...f, questions: [...f.questions, newQuestion()] }))}>+ Add question</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Creating…" : "Create test"}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// Checks everything that was read before anything is created.
function readImport(text, fallbackTitle) {
  if (!text.trim()) return { tests: [] };
  const { error, tests, skipped } = parseTests(text, fallbackTitle);
  if (error) return { error, tests: [] };
  const ready = [];
  for (const test of tests) {
    const result = validate({ ...test, title: test.title.slice(0, 255) });
    if (result.error) return { error: `"${test.title}" — ${result.error}`, tests: [] };
    ready.push(result.data);
  }
  return { tests: ready, skipped };
}

const sameTitle = (title) => title.toLowerCase().replace(/[-–—\s]+/g, " ").trim();

function ImportTests({ existingTitles, onClose }) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [picked, setPicked] = useState({});
  const [created, setCreated] = useState(0);
  const [busy, setBusy] = useState(null);
  const { error, tests, skipped } = useMemo(
    () => readImport(text, fileName.replace(/\.[^.]+$/, "") || undefined), [text, fileName]);

  const alreadyAdded = (test) => existingTitles.some(t => sameTitle(t) === sameTitle(test.title));
  const isPicked = (test, i) => picked[i] ?? !alreadyAdded(test);
  const chosen = tests.filter(isPicked);
  const remaining = chosen.length - created;
  const locked = busy !== null || created > 0;

  const show = (nextText, name = "") => { setText(nextText); setFileName(name); setPicked({}); };

  const chooseFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setBusy("reading");
    try {
      show(/\.txt$/i.test(file.name) ? await file.text() : (await readQuestionFile(file)).data.text, file.name);
    } catch (err) {
      toast.error(errorText(err, "Couldn't read the file — please try again"), { duration: 7000 });
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    setBusy("creating");
    let done = created;
    try {
      // One at a time, last first, so the newest-first list shows them in order.
      for (; done < chosen.length; done++) await createOnlineTest(chosen[chosen.length - 1 - done]);
      toast.success(`${done} test${done > 1 ? "s" : ""} created`);
      onClose();
    } catch (err) {
      setCreated(done);
      setBusy(null);
      toast.error(errorText(err, `${done} of ${chosen.length} created — press the button again to continue`));
    }
  };

  return (
    <div className="page fade-in">
      <h2 style={{ marginBottom: 20 }}>📥 Import questions</h2>
      <div className="card" style={{ marginBottom: 16 }}>
        <p style={{ marginBottom: 12 }}>
          Upload your question paper as it is. The multiple-choice questions and answer key are picked out, and each chapter becomes a test.
        </p>
        <label className="btn btn-primary" style={{ marginBottom: 16, opacity: locked ? 0.5 : 1 }}>
          {busy === "reading" ? "Reading…" : "📄 Upload PDF, Word or text file"}
          <input type="file" accept=".pdf,.docx,.txt" disabled={locked} onChange={chooseFile} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
        </label>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="import-text">Or paste the questions here. You can also correct the text after uploading.</label>
          <textarea id="import-text" className="form-textarea" style={{ minHeight: 220 }} placeholder={IMPORT_EXAMPLE}
            value={text} readOnly={locked} onChange={e => { setText(e.target.value); setPicked({}); }} />
        </div>
        {error && <p role="alert" style={{ color: "var(--danger)", marginTop: 12 }}>{error}</p>}
      </div>

      {tests.length > 0 && (
        <p style={{ marginBottom: 12 }}>
          <strong>Tick the tests to create.</strong> Click a title to check its questions.
          {skipped > 0 && ` ${skipped} written question${skipped > 1 ? "s were" : " was"} left out.`}
        </p>
      )}
      {tests.map((test, i) => (
        <div key={i} className="card" style={{ marginBottom: 12, display: "flex", gap: 14, alignItems: "flex-start" }}>
          <input type="checkbox" style={{ marginTop: 6 }} aria-label={`Create ${test.title}`} disabled={locked}
            checked={isPicked(test, i)} onChange={e => setPicked({ ...picked, [i]: e.target.checked })} />
          <details style={{ flex: 1, minWidth: 0 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>
              {test.title} · {test.questions.length} question{test.questions.length > 1 ? "s" : ""}
              {alreadyAdded(test) && <span className="badge badge-yellow" style={{ marginLeft: 8 }}>Already added</span>}
            </summary>
            {test.questions.map((q, j) => (
              <div key={j} style={{ marginTop: 14, overflowWrap: "anywhere" }}>
                <strong style={{ whiteSpace: "pre-wrap" }}>{j + 1}. {q.text}</strong>
                {q.options.map((option, k) => (
                  <div key={k} style={{ paddingLeft: 16, color: k === q.correct ? "var(--accent2)" : undefined, fontWeight: k === q.correct ? 700 : 400 }}>
                    {String.fromCharCode(65 + k)}. {option}{k === q.correct && " ✓"}
                  </div>
                ))}
              </div>
            ))}
          </details>
        </div>
      ))}

      <div style={{ display: "flex", gap: 12 }}>
        <button className="btn btn-primary" disabled={busy !== null || !remaining} onClick={submit}>
          {busy === "creating" ? "Creating…" : `Create ${remaining || ""} test${remaining === 1 ? "" : "s"}`}
        </button>
        <button className="btn btn-ghost" disabled={busy !== null} onClick={onClose}>{created ? "Close" : "Cancel"}</button>
      </div>
    </div>
  );
}

function TestResults({ testId, onBack }) {
  const [test, setTest] = useState(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = () => {
    setFailed(false);
    getOnlineTest(testId).then(r => setTest(r.data)).catch(() => setFailed(true));
  };
  useEffect(load, [testId]);

  const remove = async (s) => {
    if (!window.confirm(`Delete ${s.student_name}'s result and feedback? They will be able to take the test again.`)) return;
    try { await deleteTestSubmission(testId, s.id); toast.success("Result deleted"); load(); } catch { toast.error("Couldn't delete the result"); }
  };

  if (!test) {
    return failed
      ? <div className="page"><p style={{ marginBottom: 12 }}>Couldn't load the results.</p><button className="btn btn-ghost btn-sm" onClick={onBack}>← All tests</button></div>
      : <div className="loading-center"><div className="spinner" /></div>;
  }

  const rated = test.submissions.filter(s => s.feedback_rating);
  const averageRating = rated.length ? (rated.reduce((sum, s) => sum + s.feedback_rating, 0) / rated.length).toFixed(1) : "—";

  return (
    <div className="page fade-in">
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button className="btn btn-ghost btn-sm" onClick={onBack}>← All tests</button>
        <button className="btn btn-ghost btn-sm" onClick={load}>↻ Refresh</button>
      </div>
      <h2 style={{ marginBottom: 20 }}>{test.title}</h2>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">Submitted</div><div className="stat-value">{test.submission_count}</div></div>
        <div className="stat-card green"><div className="stat-label">Average score</div><div className="stat-value">{test.average_score ?? "—"}{test.average_score !== null && ` / ${test.question_count}`}</div></div>
        <div className="stat-card yellow"><div className="stat-label">Average rating</div><div className="stat-value">{averageRating}{rated.length > 0 && " / 5"}</div></div>
      </div>
      <div className="card">
        {test.submissions.length === 0 ? (
          <p style={{ color: "var(--muted)", textAlign: "center" }}>No one has submitted this test yet</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Roll no.</th><th>Score</th><th>Submitted</th><th>Feedback</th><th></th></tr></thead>
              <tbody>
                {test.submissions.map(s => (
                  <React.Fragment key={s.id}>
                    <tr>
                      <td style={{ fontWeight: 600 }}>{s.student_name}</td>
                      <td>{s.roll_number}</td>
                      <td>{s.score} / {s.total}</td>
                      <td>{formatTime(s.submitted_at)}</td>
                      <td style={{ maxWidth: 280, overflowWrap: "anywhere" }}>
                        {s.feedback_rating ? <>★ {s.feedback_rating}/5 · {s.feedback_difficulty}{s.feedback_comment && <div style={{ color: "var(--muted)", whiteSpace: "pre-wrap" }}>{s.feedback_comment}</div>}</> : "—"}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => setOpenId(openId === s.id ? null : s.id)}>{openId === s.id ? "Hide" : "Answers"}</button>
                          <button className="btn btn-danger btn-sm" aria-label={`Delete ${s.student_name}'s result`} onClick={() => remove(s)}>🗑</button>
                        </div>
                      </td>
                    </tr>
                    {openId === s.id && (
                      <tr><td colSpan={6}><AnswerReport questions={test.questions.map((q, i) => ({ ...q, chosen: s.answers[i] }))} /></td></tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OnlineTests() {
  const [tests, setTests] = useState(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState(null);
  const [resultsId, setResultsId] = useState(null);
  const [importing, setImporting] = useState(false);

  const load = () => {
    setFailed(false);
    getOnlineTests().then(r => setTests(r.data)).catch(() => setFailed(true));
  };
  useEffect(load, []);

  const duplicate = async (id) => {
    try {
      const { data } = await getOnlineTest(id);
      setDraft({ title: `${data.title} (copy)`.slice(0, 255), instructions: data.instructions || "", questions: data.questions });
    } catch { toast.error("Couldn't copy the test"); }
  };
  const toggle = async (t) => {
    try { await setOnlineTestOpen(t.id, !t.is_open); load(); } catch { toast.error("Couldn't update the test"); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete "${t.title}" and its ${t.submission_count} result(s)? This can't be undone.`)) return;
    try { await deleteOnlineTest(t.id); toast.success("Test deleted"); load(); } catch { toast.error("Couldn't delete the test"); }
  };

  if (draft) return <TestForm initial={draft} onCancel={() => setDraft(null)} onCreated={() => { setDraft(null); load(); }} />;
  if (importing) return <ImportTests existingTitles={(tests || []).map(t => t.title)} onClose={() => { setImporting(false); load(); }} />;
  if (resultsId) return <TestResults testId={resultsId} onBack={() => { setResultsId(null); load(); }} />;
  if (!tests && !failed) return <div className="loading-center"><div className="spinner" /></div>;

  return (
    <div className="page fade-in">
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2>📝 Tests</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={() => setImporting(true)}>📥 Import questions</button>
          <button className="btn btn-primary" onClick={() => setDraft(newTest())}>+ New test</button>
        </div>
      </div>

      {failed && (
        <div className="card" style={{ marginBottom: 16 }}>
          Couldn't load your tests. <button className="btn btn-ghost btn-sm" onClick={load}>Try again</button>
        </div>
      )}
      {tests?.length === 0 && (
        <div className="card" style={{ textAlign: "center", color: "var(--muted)" }}>No tests yet. Create one, then share its link with your students.</div>
      )}
      {tests?.map(t => (
        <div key={t.id} className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 4 }}>
            <h3 style={{ fontSize: 17, overflowWrap: "anywhere", minWidth: 0 }}>{t.title}</h3>
            <span className={`badge ${t.is_open ? "badge-green" : "badge-red"}`} style={{ alignSelf: "flex-start" }}>{t.is_open ? "Open" : "Closed"}</span>
          </div>
          <p style={{ color: "var(--muted)", fontSize: 14, marginBottom: 14 }}>
            {t.question_count} question{t.question_count > 1 ? "s" : ""} · {t.submission_count} submitted
            {t.average_score !== null && ` · average ${t.average_score}/${t.question_count}`} · {formatTime(t.created_at)}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary btn-sm" onClick={() => copyLink(t.code)}>🔗 Copy student link</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setResultsId(t.id)}>📊 Results</button>
            <button className="btn btn-ghost btn-sm" onClick={() => toggle(t)}>{t.is_open ? "Close test" : "Reopen test"}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => duplicate(t.id)}>Copy & edit</button>
            <button className="btn btn-danger btn-sm" onClick={() => remove(t)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}
