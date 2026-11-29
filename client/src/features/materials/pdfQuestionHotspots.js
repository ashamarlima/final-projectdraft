//Find where a recognised question sits on a rendered PDF page.
//
//The model returns the question's text and page, not coordinates (it cannot
//be trusted to invent those). The browser already has the page's text layer
//from pdf.js, so the question is located by matching its text against the
//items on that page and taking the union of the matched item boxes.
//
//The matcher is deliberately forgiving about case, whitespace and curly
//quotes, and falls back to a shorter prefix when the model paraphrased the
//opening but kept the body.

const MIN_SNIPPET_CHARS = 12;

export function normalizePdfText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

//pdf.js's Util.transform, inlined so the matcher stays a pure function that
//can be tested without loading the PDF runtime.
function transform(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];
}

//The page as one normalized string, plus which text item owns each
//character. A space between items keeps words from fusing together.
function indexPage(items) {
  let text = "";

  const owners = [];

  items.forEach((item, index) => {
    const value = normalizePdfText(item?.str);

    if (!value) {
      return;
    }

    if (text) {
      text += " ";
      owners.push(-1);
    }

    for (const character of value) {
      text += character;
      owners.push(index);
    }
  });

  return { text, owners };
}

function candidates(question) {
  const full = normalizePdfText(question);

  if (!full) {
    return [];
  }

  const lengths = [
    full.length,
    200,
    140,
    100,
    70,
    45,
    30,
    20,
    MIN_SNIPPET_CHARS
  ];

  return [
    ...new Set(
      lengths
        .filter(
          (length) =>
            length >= MIN_SNIPPET_CHARS &&
            length <= full.length
        )
        .map((length) => full.slice(0, length))
    )
  ];
}

/**
 * @param {object} params
 * @param {Array} params.items pdf.js TextContent items, each with
 *   `str`, `transform`, `width` and `height`
 * @param {object} params.viewport the page viewport used to render it
 * @param {string} params.question the recognised question text
 * @returns {{x:number,y:number,width:number,height:number}|null}
 *   a CSS-pixel rectangle relative to the rendered page, or null when the
 *   text could not be found
 */
export function findQuestionRect({
  items,
  viewport,
  question
}) {
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    !viewport ||
    !Array.isArray(viewport.transform)
  ) {
    return null;
  }

  const { text, owners } = indexPage(items);

  if (!text) {
    return null;
  }

  const scale = Number(viewport.scale) || 1;

  for (const candidate of candidates(question)) {
    const start = text.indexOf(candidate);

    if (start === -1) {
      continue;
    }

    const end = start + candidate.length;

    const indexes = new Set();

    for (let position = start; position < end; position += 1) {
      const owner = owners[position];

      if (owner >= 0) {
        indexes.add(owner);
      }
    }

    let box = null;

    for (const index of indexes) {
      const item = items[index];

      if (
        !item ||
        !Array.isArray(item.transform) ||
        !Number.isFinite(item.width)
      ) {
        continue;
      }

      const tx = transform(
        viewport.transform,
        item.transform
      );

      const fontHeight =
        Math.hypot(tx[2], tx[3]) ||
        Math.abs(Number(item.height) * scale) ||
        10;

      const left = tx[4];
      const top = tx[5] - fontHeight;
      const right =
        left + Math.max(1, Math.abs(item.width * scale));
      const bottom = top + Math.max(1, fontHeight);

      box = box
        ? {
            left: Math.min(box.left, left),
            top: Math.min(box.top, top),
            right: Math.max(box.right, right),
            bottom: Math.max(box.bottom, bottom)
          }
        : { left, top, right, bottom };
    }

    if (!box) {
      continue;
    }

    const padding = 3;

    return {
      x: box.left - padding,
      y: box.top - padding,
      width: box.right - box.left + padding * 2,
      height: box.bottom - box.top + padding * 2
    };
  }

  return null;
}
