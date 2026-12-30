export const IMPORT_EXAMPLE = `Chapter 1 – Subject name

Q1. First question?
A. First option
B. Second option
C. Third option

Q2. Second question?
A. First option
B. Second option

Answer Key
Q1 B
Q2 A`;

// Bullets, including the private-use characters Word's bullets become in PDFs
const BULLETS = /^[\s•●▪■○◦·*\-–—\uE000-\uF8FF]+/;
const HEADING = /^(chapter|unit|module|lesson)\s+(\d+|[IVX]+)\s*(?:[-–—:.]\s*(.*))?$/i;
const TITLE = /^title\s*:\s*(.+)$/i;
const SECTION = /^(section|part)\s+([A-Z]|\d+|[IVX]+)\b/i;
const KEY_HEADING = /^(answer\s*keys?\b|answers\s*:?$)/i;
const QUESTION = /^(?:Q(?:uestion)?\s*\.?\s*(\d+)(?:\s*[.):\-–]\s*|\s+)|(\d+)\s*[.)](?!\d)\s*)(.+)$/i;
const INLINE_ANSWER = /^(?:correct\s+)?ans(?:wer)?\s*[:\-–.]\s*\(?([A-F])\)?(?:[\s.,:)\-–].*)?$/i;
const KEY_ENTRY = /(?:Q\s*\.?\s*)?(\d+)\s*[.):\-–]*\s*\(?([A-F])\)?(?=[\s,;]|$)/gi;
const KEY_LINE = /^(?:(?:Q\s*\.?\s*)?\d+\s*[.):\-–]*\s*\(?[A-F]\)?(?:[\s,;|]+|$))+$/i;
const KEY_WITH_TEXT = /^(?:Q\s*\.?\s*)?(\d+)\s*[.):\-–]*\s*\(?([A-F])\s*[.):\-–]\s*\S/i;
const WRITTEN = /short|long|descriptive|written|essay|situation|application|case stud|calculation|practical|theory/i;
const CHOICE = /multiple|choice|mcq|objective/i;

const letterIndex = (letter) => letter.toUpperCase().charCodeAt(0) - 65;

// Splits "A. one  B. two  C. three" into its options. Returns null if the line
// doesn't start with an option letter.
function readOptions(line) {
  // Tolerates stray letters before a capital, e.g. a typo such as "ssB."
  const first = line.match(/^(?:[a-z]{0,2}([A-F])|\(?([A-Fa-f]))\s*[.)]\s*(.+)$/);
  if (!first) return null;
  const options = [];
  let letter = first[1] || first[2];
  let rest = first[3];
  for (;;) {
    const next = String.fromCharCode(letter.charCodeAt(0) + 1);
    const split = rest.match(new RegExp(`^(.+?)\\s+\\(?${next}\\s*[.)]\\s+(.+)$`));
    options.push({ index: letterIndex(letter), text: (split ? split[1] : rest).trim() });
    if (!split) return options;
    letter = next;
    rest = split[2];
  }
}

// Reads the multiple-choice questions out of a question bank's text: chapters,
// questions, options, and answers given either after each question or in an
// answer key. Written questions are left out and counted. Each chapter (or
// "Title:" line) becomes one test shaped like the New test form.
// Without chapters, the test is named after the file, or for pasted text after
// the first line above the questions. Returns { tests, skipped } or { error }.
export function parseTests(text, fileTitle) {
  const tests = [];
  let test = null;
  let question = null;
  let inKey = false;
  let section = null;      // "choice", "written", or null when unknown
  let keyNumber = null;    // key laid out as a table: number, then letter
  let headingOpen = false; // the previous line was a long heading that may wrap
  let afterBlank = false;
  let firstLine = null;    // pasted text often opens with the test's name

  const startTest = (title, number = null) => {
    test = { title, number, instructions: "", questions: [], key: {} };
    tests.push(test);
    question = null;
    inKey = false;
    section = null;
  };
  const addKey = (number, letter) => {
    if (!(number in test.key)) test.key[number] = letterIndex(letter);
  };

  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(BULLETS, "").trim();
    if (!line) {
      if (!lines[i].trim()) { afterBlank = true; headingOpen = false; }
      continue;
    }
    const wrapsHeading = headingOpen;
    const separated = afterBlank;
    headingOpen = false;
    afterBlank = false;

    const title = line.match(TITLE);
    if (title) { startTest(title[1]); continue; }

    const heading = line.match(HEADING);
    if (heading) {
      const number = heading[2].toUpperCase();
      const known = tests.find(t => t.number === number);
      if (inKey && known) { test = known; continue; } // one key at the end covering every chapter
      startTest(line.replace(/\s*\((?:LO|CO)[^)]*\)\s*$/i, ""), number);
      headingOpen = line.length >= 45;
      continue;
    }

    if (KEY_HEADING.test(line)) {
      const chapter = line.match(/(?:chapter|unit|module|lesson)\s+(\d+|[IVX]+)/i);
      const known = chapter && tests.find(t => t.number === chapter[1].toUpperCase());
      if (known) test = known;
      if (!test) startTest(fileTitle || firstLine || "Imported test");
      inKey = true;
      question = null;
      keyNumber = null;
      continue;
    }

    if (inKey) {
      if (KEY_LINE.test(line)) {
        for (const [, number, letter] of line.matchAll(KEY_ENTRY)) addKey(number, letter);
        keyNumber = null;
        continue;
      }
      const explained = line.match(KEY_WITH_TEXT);
      if (explained) { addKey(explained[1], explained[2]); continue; }
      const onlyNumber = line.match(/^(?:Q\s*\.?\s*)?(\d+)\s*[.):]?$/i);
      if (onlyNumber) { keyNumber = onlyNumber[1]; continue; }
      if (keyNumber && /^[A-F]$/i.test(line)) addKey(keyNumber, line);
      keyNumber = null;
      continue;
    }

    if (SECTION.test(line)) {
      question = null;
      section = CHOICE.test(line) ? "choice" : WRITTEN.test(line) ? "written" : null;
      continue;
    }

    const instructions = line.match(/^instructions\s*:\s*(.+)$/i);
    if (instructions && test && !test.questions.length) { test.instructions = instructions[1]; continue; }

    const start = line.match(QUESTION);
    if (start) {
      if (!test) startTest(fileTitle || firstLine || "Imported test");
      question = { number: start[1] || start[2], text: start[3], options: [], correct: null, section, capitals: true };
      test.questions.push(question);
      continue;
    }

    if (!question) {
      if (!test && !firstLine && line.length <= 120) firstLine = line;
      if (wrapsHeading && line.length <= 60) test.title = `${test.title} ${line}`.replace(/\s*\((?:LO|CO)[^)]*\)\s*$/i, "");
      continue;
    }

    const answer = line.match(INLINE_ANSWER);
    if (answer && question.options.length) {
      question.correct = letterIndex(answer[1]);
      continue;
    }

    const options = readOptions(line);
    if (options && options[0].index === question.options.length) {
      if (/^\(?[a-f]\s*[.)]/.test(line)) question.capitals = false;
      question.options.push(...options.map(o => o.text));
    } else if (options && question.options.length && !question.problem) {
      question.problem = `Line ${i + 1}: expected option ${String.fromCharCode(65 + question.options.length)}`;
    } else if (question.correct !== null || (separated && question.options.length)) {
      question = null; // text after the question has ended
    } else if (question.options.length) {
      question.options[question.options.length - 1] += ` ${line}`;
    } else {
      question.text += ` ${line}`;
    }
  }

  let skipped = 0;
  const result = [];
  for (const { title, instructions, questions, key } of tests) {
    const chosen = [];
    for (const q of questions) {
      const correct = q.correct ?? key[q.number] ?? null;
      // "a) … b) …" under a written question looks like options, so without an
      // answer or a multiple-choice heading only capital letters count.
      const isChoice = q.section !== "written" && q.options.length >= 2
        && (correct !== null || q.section === "choice" || q.capitals);
      if (!isChoice) { skipped++; continue; }
      if (q.problem) return { error: `"${title}", question ${q.number} — ${q.problem}` };
      if (correct === null) return { error: `"${title}", question ${q.number} — no answer found. Add a line such as "Answer: B" below its options` };
      if (correct >= q.options.length) return { error: `"${title}", question ${q.number} — the answer is ${String.fromCharCode(65 + correct)}, but there are only ${q.options.length} options` };
      chosen.push({ text: q.text, options: q.options, correct });
    }
    if (chosen.length) result.push({ title, instructions, questions: chosen });
  }
  if (!result.length) {
    return { error: "No multiple-choice questions found. If this is a Word file with automatic numbering, save it as a PDF and upload that" };
  }
  return { tests: result, skipped };
}
