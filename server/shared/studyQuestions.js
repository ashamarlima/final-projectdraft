//Negative history for the AI study tools.
//
//Both flashcards and quizzes are generated repeatedly from the same
//source, and a model will happily write the same question again. The
//client sends the questions it has already been asked (kept per slice in
//sessionStorage), the prompt tells the model to avoid them, and this
//module removes any that still slip through.
//
//The comparison form mirrors
//client/src/shared/storage/studySessionCache.js: case, punctuation at the
//ends and extra spacing are not what makes two questions different.

const MAX_ASKED = 100;

const MAX_QUESTION_LENGTH = 300;

function normalizeQuestion(text) {
    return String(text ?? '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(
            /^[\s"'“”‘’.,;:!?()[\]-]+|[\s"'“”‘’.,;:!?()[\]-]+$/g,
            ''
        )
        .trim();
}

//The request's list, made safe: strings only, each clipped, repeats
//dropped, and the count capped so a crafted body cannot grow the prompt
//without bound.
function cleanAskedQuestions(value) {
    if (!Array.isArray(value)) {
        return [];
    }

    const seen = new Set();
    const kept = [];

    for (const item of value) {
        if (typeof item !== 'string') {
            continue;
        }

        const text = item
            .trim()
            .slice(0, MAX_QUESTION_LENGTH);

        const key = normalizeQuestion(text);

        if (!text || !key || seen.has(key)) {
            continue;
        }

        seen.add(key);
        kept.push(text);

        if (kept.length >= MAX_ASKED) {
            break;
        }
    }

    return kept;
}

//Drop generated items whose question was already asked. `select` reads the
//question out of an item, because flashcards and quiz questions share the
//field name but not the rest of their shape. A missing question text is
//dropped too: it could never be deduplicated later.
function excludeAskedQuestions(
    items,
    askedQuestions,
    select = (item) => item?.question
) {
    const asked = new Set(
        cleanAskedQuestions(askedQuestions).map(
            normalizeQuestion
        )
    );

    const list = Array.isArray(items) ? items : [];

    if (asked.size === 0) {
        return list;
    }

    return list.filter((item) => {
        const key = normalizeQuestion(select(item));

        return Boolean(key) && !asked.has(key);
    });
}

module.exports = {
    normalizeQuestion,
    cleanAskedQuestions,
    excludeAskedQuestions
};
