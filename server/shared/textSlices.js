//Text slicing for the AI study tools.
//
//A lesson PDF or a long note holds far more text than one generation
//should read. Sending the whole document on every Regenerate produces
//questions about the same opening pages, over and over. The document is
//therefore cut into ordered slices, and the client works through them.
//
//The cut points are paragraphs, not character counts: a paragraph is the
//smallest block that still means something, so a slice never begins in
//the middle of a sentence. Only a paragraph larger than one slice is split
//further, and then at sentence boundaries; a hard character cut is the
//last resort for a single enormous sentence.
//
//The split is deterministic for a given text and budget, which is what
//lets the client cache slices by index without ever holding the text:
//slice 2 of a lesson today is the same block of text tomorrow.

const DEFAULT_MAX_CHARS = 6000;

//A ceiling for absurd input. A lesson's stored text is already capped at
//200k characters, so this only guards a note with an outsized text layer.
const MAX_SLICES = 200;

function normalizeMaxChars(value) {
    const number = Math.trunc(Number(value));

    return Number.isFinite(number) && number > 0
        ? number
        : DEFAULT_MAX_CHARS;
}

//Paragraphs are the semantic unit: blank lines separate them, and a
//heading or a bullet list is one of them.
function paragraphsOf(text) {
    return String(text ?? '')
        .replace(/\r\n/g, '\n')
        .split(/\n\s*\n+/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean);
}

//Break an oversized paragraph at sentence ends. A sentence that is still
//over the budget is cut hard, because there is nowhere sensible left to
//cut it.
function splitAtSentences(block, maxChars) {
    const sentences = block.split(/(?<=[.!?])\s+/);

    const chunks = [];

    let current = '';

    for (const sentence of sentences) {
        if (!current) {
            current = sentence;

            continue;
        }

        if (current.length + 1 + sentence.length <= maxChars) {
            current += ` ${sentence}`;

            continue;
        }

        chunks.push(current);

        current = sentence;
    }

    if (current) {
        chunks.push(current);
    }

    return chunks.flatMap((chunk) => {
        if (chunk.length <= maxChars) {
            return [chunk];
        }

        const pieces = [];

        for (
            let index = 0;
            index < chunk.length;
            index += maxChars
        ) {
            pieces.push(
                chunk.slice(index, index + maxChars)
            );
        }

        return pieces;
    });
}

function buildSlices(paragraphs, maxChars) {
    const slices = [];

    let current = '';

    const flush = () => {
        if (current.trim()) {
            slices.push(current.trim());
        }

        current = '';
    };

    for (const paragraph of paragraphs) {
        const blocks =
            paragraph.length > maxChars
                ? splitAtSentences(paragraph, maxChars)
                : [paragraph];

        for (const block of blocks) {
            if (!current) {
                current = block;

                continue;
            }

            //the blank line the paragraphs were split on is restored
            //inside a slice, so the text reads as it did originally
            if (
                current.length + 2 + block.length <=
                maxChars
            ) {
                current += `\n\n${block}`;

                continue;
            }

            flush();

            current = block;
        }
    }

    flush();

    //an empty document is still one (empty) slice, so callers never have
    //to special-case a zero-slice source
    return slices.length ? slices : [''];
}

//Cut a source into ordered slices. The returned totalSlices is what the
//client stores beside activeSlice.
function sliceText(text, { maxChars = DEFAULT_MAX_CHARS } = {}) {
    const slices = buildSlices(
        paragraphsOf(text),
        normalizeMaxChars(maxChars)
    ).slice(0, MAX_SLICES);

    return {
        slices,
        totalSlices: slices.length
    };
}

function normalizeIndex(index, totalSlices) {
    const number = Math.trunc(Number(index));

    if (!Number.isFinite(number) || number < 0) {
        return 0;
    }

    return Math.min(
        number,
        Math.max(totalSlices - 1, 0)
    );
}

//One slice, addressed by index. A stale or out-of-range index is clamped
//rather than refused: the client may hold a slice count from before the
//document was re-read, and the nearest slice is still useful.
function sliceAt(text, index, options) {
    const { slices, totalSlices } = sliceText(
        text,
        options
    );

    const sliceIndex = normalizeIndex(
        index,
        totalSlices
    );

    return {
        text: slices[sliceIndex],
        sliceIndex,
        totalSlices
    };
}

module.exports = {
    DEFAULT_MAX_CHARS,
    sliceText,
    sliceAt
};
