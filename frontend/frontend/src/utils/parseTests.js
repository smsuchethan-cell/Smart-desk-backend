export const IMPORT_EXAMPLE = `Title: Subject name — Unit 1

1. First question?
A. First option
B. Second option
C. Third option
Answer: B

2. Second question?
A. First option
B. Second option
Answer: A`;

// Turns pasted text (see IMPORT_EXAMPLE) into tests shaped like the New test
// form. Each "Title:" line starts another test. Returns { tests } or { error }.
export function parseTests(text) {
  const tests = [];
  let test = null;
  let question = null;
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/^[\s•]+/, "").trim();
    if (!line) continue;
    const fail = (message) => ({ error: `Line ${i + 1}: ${message}` });

    const title = line.match(/^title\s*:\s*(.+)$/i);
    if (title) {
      test = { title: title[1], instructions: "", questions: [] };
      tests.push(test);
      question = null;
      continue;
    }
    if (!test) return fail('start with a "Title:" line');

    const instructions = line.match(/^instructions\s*:\s*(.+)$/i);
    if (instructions && !question) { test.instructions = instructions[1]; continue; }

    const start = line.match(/^(?:Q\s*)?\d+\s*[.)]\s+(.+)$/i);
    if (start) {
      question = { text: start[1], options: [], correct: null };
      test.questions.push(question);
      continue;
    }
    if (!question) return fail('expected a question such as "1. What is…?"');

    const answer = line.match(/^answer\s*:\s*([A-F])\.?$/i);
    if (answer) {
      question.correct = answer[1].toUpperCase().charCodeAt(0) - 65;
      if (question.correct >= question.options.length) return fail(`there is no option ${answer[1].toUpperCase()}`);
      continue;
    }
    if (question.correct !== null) return fail("expected the next question after the answer");

    const option = line.match(/^([A-F])\s*[.)]\s*(.+)$/i);
    if (option) {
      const expected = String.fromCharCode(65 + question.options.length);
      if (option[1].toUpperCase() !== expected) return fail(`expected option ${expected}`);
      question.options.push(option[2]);
    } else if (question.options.length) {
      question.options[question.options.length - 1] += ` ${line}`;
    } else {
      question.text += `\n${line}`;
    }
  }
  return { tests };
}
