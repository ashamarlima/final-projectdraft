//Read the printed answer choices on a multiple-choice question.
//
//New scans store options as { label, text } on the section. Older scans
//only kept the question's text, so the same helper also recognises the
//common printed forms ("A. ...", "(B) ...", "C) ...") and returns nothing
//for a normal short-answer question.
//
//The parser looks for a run that starts at A and continues in order. That
//one rule is what keeps a sentence such as "Vitamin A. It helps..." from
//looking like an answer option.

const LETTERS = Array.from(
  { length: 8 },
  (_, index) => String.fromCharCode(65 + index)
);

const MAX_OPTIONS = 8;
const MAX_OPTION_CHARS = 1000;

const OPTION_PREFIX = /^\(?([A-Ha-h])\)?[.):-]\s*/;

function normalize(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function nextLabel(labels) {
  for (const label of LETTERS) {
    if (!labels.has(label)) {
      return label;
    }
  }

  return "";
}

function cleanOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) {
    return [];
  }

  const labels = new Set();
  const texts = new Set();
  const choices = [];

  for (const raw of rawOptions) {
    if (choices.length >= MAX_OPTIONS) {
      break;
    }

    const isObject =
      raw && typeof raw === "object" && !Array.isArray(raw);

    let label = isObject
      ? String(raw.label ?? "").trim().toUpperCase()
      : "";

    let text = String(
      isObject ? raw.text ?? raw.option ?? "" : raw ?? ""
    ).trim();

    const prefix = OPTION_PREFIX.exec(text);

    if (prefix) {
      const printedLabel = prefix[1].toUpperCase();

      if (!label) {
        label = printedLabel;
      }

      if (label === printedLabel) {
        text = text
          .slice(prefix[0].length)
          .trim();
      }
    }

    text = text.slice(0, MAX_OPTION_CHARS).trim();

    if (!text) {
      continue;
    }

    if (!/^[A-H]$/.test(label) || labels.has(label)) {
      label = nextLabel(labels);
    }

    const key = normalize(text);

    if (!key || texts.has(key)) {
      continue;
    }

    labels.add(label);
    texts.add(key);
    choices.push({ label, text });
  }

  return choices;
}

//Find all option markers, then take the first ordered A, B, C... run that
//has at least two options. A marker needs whitespace before it, so letters
//inside a word are never candidates.
function optionsFromText(rawText) {
  const text = String(rawText ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();

  if (!text) {
    return [];
  }

  const markers = [];
  const pattern =
    /(^|\s)(?:\(([A-Ha-h])\)|([A-Ha-h])[.):-])\s+/g;

  let match;

  while ((match = pattern.exec(text))) {
    markers.push({
      label: (match[2] || match[3]).toUpperCase(),
      labelStart: match.index + match[1].length,
      contentStart: pattern.lastIndex
    });
  }

  for (let start = 0; start < markers.length; start += 1) {
    if (markers[start].label !== LETTERS[0]) {
      continue;
    }

    const run = [];
    let expected = 0;

    for (
      let index = start;
      index < markers.length &&
      run.length < MAX_OPTIONS;
      index += 1
    ) {
      const marker = markers[index];

      if (marker.label !== LETTERS[expected]) {
        break;
      }

      const end =
        index + 1 < markers.length
          ? markers[index + 1].labelStart
          : text.length;

      const value = text
        .slice(marker.contentStart, end)
        .replace(/\s+/g, " ")
        .trim();

      if (!value) {
        break;
      }

      run.push({
        label: marker.label,
        text: value.slice(0, MAX_OPTION_CHARS)
      });

      expected += 1;
    }

    if (run.length >= 2) {
      return run;
    }
  }

  return [];
}

/**
 * @param {object} section a section or question returned by the sections API
 * @returns {Array<{label:string,text:string}>} two or more choices, or []
 */
export function getQuestionChoices(section) {
  if (!section || section.kind !== "question") {
    return [];
  }

  const stored = cleanOptions(section.options);

  //A fresh scan has a reliable structured list. Only fall back to reading
  //the text when it does not, which is the case for lessons scanned before
  //options were stored.
  if (stored.length >= 2) {
    return stored;
  }

  return optionsFromText(
    section.text || section.title
  );
}
