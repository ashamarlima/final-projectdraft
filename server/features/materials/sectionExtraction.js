//Recognising the structure of a lesson PDF once, in the background.
//
//The result is stored as LessonSection rows, so opening a lesson never has
//to call the model again just to draw its click targets. Extraction is
//best-effort: a lesson whose scan fails still opens as a normal PDF, and an
//admin can re-scan it later.
//
//The PDF's own per-page text is used rather than the whole document, because
//a page number is what lets the reader anchor a question to the right page
//in the browser. A photo-origin lesson (or a scanned PDF read by the vision
//model) has no text layer, so its stored transcription is used as one page.

const LessonMaterial = require('./models/LessonMaterial');
const LessonSection = require('./models/LessonSection');

const ai = require('../../shared/ai');
const { extractPdfPages } = require('../../shared/pdf');

const {
    getStorageDriver,
    readObjectBuffer
} = require('../../shared/storage');

//Enough context for the model to recognise structure without sending an
//entire textbook: about four to six pages per call. Long lessons are split
//into several calls, capped so one upload cannot fan out indefinitely.
const MAX_CHUNK_CHARS = 16000;
const MAX_CHUNKS = 12;

const MAX_SECTIONS = 160;
const MAX_TITLE_CHARS = 200;
const MAX_SECTION_TEXT_CHARS = 3000;
const MAX_OPTIONS = 8;
const MAX_OPTION_CHARS = 1000;

const OPTION_PREFIX = /^\(?([A-Ha-h])\)?[.):-]\s*/;

//The ids being extracted in this process. This both stops two requests
//starting the same scan and lets a list call report "pending" before the
//database write has landed.
const running = new Set();

function isSectionExtractionRunning(materialId) {
    return running.has(String(materialId));
}

//split a page that is larger than the whole budget, keeping the page
//number on every part
function splitText(text, size) {
    const parts = [];

    for (let start = 0; start < text.length; start += size) {
        parts.push(text.slice(start, start + size));
    }

    return parts;
}

//Pack pages into prompts, never splitting a page unless it alone is larger
//than the budget. A part keeps its page number, so two adjacent parts of
//the same page are indistinguishable to the model and are deduplicated
//afterwards.
function chunkPages(pages) {
    const chunks = [];

    let current = [];
    let currentLength = 0;

    for (const page of pages) {
        const text = String(page.text || '').trim();

        if (!text) {
            continue;
        }

        const parts =
            text.length > MAX_CHUNK_CHARS
                ? splitText(text, MAX_CHUNK_CHARS)
                : [text];

        for (const part of parts) {
            if (
                currentLength > 0 &&
                currentLength + part.length > MAX_CHUNK_CHARS
            ) {
                chunks.push(current);

                current = [];
                currentLength = 0;
            }

            current.push({
                page: page.page,
                text: part
            });

            currentLength += part.length;
        }
    }

    if (current.length > 0) {
        chunks.push(current);
    }

    return chunks.slice(0, MAX_CHUNKS);
}

function formatChunk(chunk) {
    return chunk
        .map(
            (page) =>
                `[[Page ${page.page}]]\n${page.text}`
        )
        .join('\n\n');
}

function normalize(value) {
    return String(value ?? '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

//Turn the model's option rows into A/B/C choices. It accepts both the
//object shape the prompt asks for and a bare string list, and strips a
//printed "A." prefix from the option text so the chat can render its own
//label without repeating the letter.
function cleanOptions(rawOptions) {
    if (!Array.isArray(rawOptions)) {
        return [];
    }

    const labels = new Set();
    const texts = new Set();
    const cleaned = [];

    for (const raw of rawOptions) {
        if (cleaned.length >= MAX_OPTIONS) {
            break;
        }

        const isObject =
            raw && typeof raw === 'object' && !Array.isArray(raw);

        let label = isObject
            ? String(raw.label ?? '').trim().toUpperCase()
            : '';

        let text = String(
            isObject ? raw.text ?? raw.option ?? '' : raw ?? ''
        ).trim();

        const prefix = OPTION_PREFIX.exec(text);

        if (prefix) {
            const printedLabel = prefix[1].toUpperCase();

            if (!label) {
                label = printedLabel;
            }

            if (label === printedLabel) {
                text = text.slice(prefix[0].length).trim();
            }
        }

        text = text.slice(0, MAX_OPTION_CHARS);

        if (!text) {
            continue;
        }

        //The label is only a display aid: when the model omits or repeats
        //one, fall back to the next letter instead of rejecting the option.
        if (!/^[A-H]$/.test(label) || labels.has(label)) {
            let next = 0;

            while (
                next < 26 &&
                labels.has(String.fromCharCode(65 + next))
            ) {
                next += 1;
            }

            label = String.fromCharCode(65 + next);
        }

        const key = normalize(text);

        if (!key || texts.has(key)) {
            continue;
        }

        labels.add(label);
        texts.add(key);
        cleaned.push({ label, text });
    }

    return cleaned;
}

//Turn the model's rows into what the collection accepts. Everything that
//could be invented or unsafe is filtered here: the page must be one of the
//pages actually sent, an unknown kind becomes a section, and duplicate
//items (the same text found twice, or a page split across chunks) are
//removed.
function cleanSections(rawSections, pages) {
    const pageNumbers = new Set(
        pages.map((page) => Number(page.page))
    );

    const seen = new Set();
    const cleaned = [];

    for (const raw of rawSections) {
        if (!raw || typeof raw !== 'object') {
            continue;
        }

        const text = String(raw.text ?? '')
            .trim()
            .slice(0, MAX_SECTION_TEXT_CHARS);

        const rawTitle = String(raw.title ?? '').trim();

        const title = (
            rawTitle || text.split('\n')[0]
        ).slice(0, MAX_TITLE_CHARS);

        if (!title) {
            continue;
        }

        //a page the model made up would put a click target on the wrong
        //page, so it is dropped rather than guessed at
        const page = Number(raw.page);

        const safePage =
            Number.isInteger(page) && pageNumbers.has(page)
                ? page
                : null;

        const kind =
            raw.kind === 'question' ? 'question' : 'section';

        //the same question often appears twice when a page is split across
        //two prompts; the first copy wins
        const key = [
            kind,
            normalize(title),
            normalize(text).slice(0, 160)
        ].join('|');

        if (seen.has(key)) {
            continue;
        }

        seen.add(key);

        cleaned.push({
            kind,
            title,
            text,
            page: safePage,
            options:
                kind === 'question'
                    ? cleanOptions(raw.options)
                    : []
        });

        if (cleaned.length >= MAX_SECTIONS) {
            break;
        }
    }

    //stable sort: pages in order, and the model's reading order within a
    //page kept as it was
    return cleaned.sort(
        (first, second) =>
            (first.page ?? Number.MAX_SAFE_INTEGER) -
            (second.page ?? Number.MAX_SAFE_INTEGER)
    );
}

//The pages to send. A text-layer PDF is parsed again from storage, so the
//scan works for legacy rows and for a re-scan without keeping a second copy
//of the document. A photo-origin lesson -- or a PDF with no text layer --
//falls back to the transcription already stored on the material.
async function loadPages(material) {
    if (material.sourceKind !== 'image') {
        try {
            const buffer = await readObjectBuffer(
                material.storageKey,
                getStorageDriver()
            );

            const parsed = await extractPdfPages(buffer);

            if (parsed.pages.length > 0) {
                return parsed.pages;
            }

            if (parsed.text) {
                return [
                    { page: 1, text: parsed.text }
                ];
            }
        } catch (error) {
            console.warn(
                'Unable to parse the lesson PDF for section extraction:',
                error.message
            );
        }
    }

    const text = String(
        material.extractedText || ''
    ).trim();

    return text
        ? [{ page: 1, text }]
        : [];
}

//Run one extraction to completion. Exported so the backfill script can
//await it; the request path uses scheduleSectionExtraction instead.
async function extractSectionsForMaterial(materialId) {
    const material = await LessonMaterial.findById(
        materialId
    );

    if (!material) {
        return null;
    }

    if (!String(material.extractedText || '').trim()) {
        await LessonSection.deleteMany({
            material: material._id
        });

        material.sectionsStatus = 'none';
        material.sectionsExtractedAt = null;

        await material.save();

        return [];
    }

    try {
        const pages = await loadPages(material);

        const chunks = chunkPages(pages);

        const rawSections = [];

        for (const chunk of chunks) {
            const found = await ai.extractLessonSections(
                formatChunk(chunk)
            );

            rawSections.push(...found);
        }

        const sections = cleanSections(
            rawSections,
            pages
        );

        //replace only after a successful scan, so a failed re-scan leaves
        //the previous click targets in place
        await LessonSection.deleteMany({
            material: material._id
        });

        if (sections.length > 0) {
            await LessonSection.insertMany(
                sections.map((section, index) => ({
                    ...section,
                    material: material._id,
                    order: index
                }))
            );
        }

        material.sectionsStatus = 'ready';
        material.sectionsExtractedAt = new Date();

        await material.save();

        return sections;
    } catch (error) {
        console.error(
            'Lesson section extraction failed:',
            error
        );

        material.sectionsStatus = 'failed';

        await material.save().catch((saveError) => {
            console.error(
                'Unable to record the failed section scan:',
                saveError
            );
        });

        throw error;
    }
}

//Start an extraction without making the caller wait for it. Returns false
//when one is already running for this lesson, so a burst of student
//requests only ever costs one scan.
function scheduleSectionExtraction(materialId) {
    const key = String(materialId);

    if (running.has(key)) {
        return false;
    }

    running.add(key);

    setImmediate(() => {
        extractSectionsForMaterial(key)
            .catch(() => {
                //already logged and stamped as failed; there is no caller
                //waiting for this one
            })
            .finally(() => {
                running.delete(key);
            });
    });

    return true;
}

module.exports = {
    MAX_CHUNK_CHARS,
    MAX_CHUNKS,
    chunkPages,
    cleanOptions,
    cleanSections,
    extractSectionsForMaterial,
    isSectionExtractionRunning,
    scheduleSectionExtraction
};
