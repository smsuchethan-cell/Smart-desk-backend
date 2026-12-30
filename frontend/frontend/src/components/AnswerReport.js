import React from "react";

// Question-by-question report, shared by the student result page and the
// staff results view. Each question is { text, options, correct, chosen }.
export default function AnswerReport({ questions }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {questions.map((q, i) => {
        const skipped = q.chosen === null || q.chosen === undefined;
        const right = q.chosen === q.correct;
        return (
          <div key={i} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
              <strong style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{i + 1}. {q.text}</strong>
              <span className={`badge ${right ? "badge-green" : skipped ? "badge-yellow" : "badge-red"}`} style={{ whiteSpace: "nowrap" }}>
                {right ? "✓ Correct" : skipped ? "Not answered" : "✗ Wrong"}
              </span>
            </div>
            {q.options.map((option, j) => {
              const isCorrect = j === q.correct;
              const isChosen = j === q.chosen;
              const rgb = isCorrect ? "var(--accent2-rgb)" : isChosen ? "var(--danger-rgb)" : null;
              return (
                <div key={j} style={{
                  padding: "8px 12px", marginTop: 6, borderRadius: 8, fontSize: 14, overflowWrap: "anywhere",
                  background: rgb ? `rgba(${rgb},0.12)` : "transparent",
                }}>
                  {option}
                  {isCorrect && <strong> — correct answer</strong>}
                  {isChosen && <strong>{isCorrect ? " (chosen)" : " — chosen"}</strong>}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
