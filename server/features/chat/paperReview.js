//The marked papers behind a student's grades, read for the study assistant.
//
//A term's mark is a number, but the page the teacher attached says *where*
//the number was lost: which question was wrong, what was written, what the
//right answer is. That is what a student revising actually needs, and it is
//also the most specific thing a video can be found for -- "the quadratic
//formula" rather than "Maths".
//
//Reading a photograph costs a paid vision call per page, so a paper is read
//once and the reading is kept on the paper itself (aiReview in
//models/GradePaper.js). After that every message reuses it for free, and a
//message only reads the papers that have never been read, a couple at a
//time so one long chat cannot run through a term's pile in a single request.
//
//Nothing here fails the chat: a paper that cannot be read is skipped and the
//assistant answers from the marks as before.

const GradePaper = require('../users/models/GradePaper');

const { findPaperMistakes } = require('../../shared/ai');

//How many unread papers one message may read. Two keeps a single message to
//two vision calls run side by side, and the rest are picked up next time.
const MAX_SCAN_PER_MESSAGE = 2;

//How much of the reading travels with one message, so a term with a dozen
//pages does not turn every reply into a wall of text.
const MAX_REVIEWS_FOR_CHAT = 6;
const MAX_MISTAKES_FOR_CHAT = 12;
const MAX_PROMPT_CHARS = 4000;

const TERM_LABELS = {
    term1: 'Term 1',
    term2: 'Term 2'
};

const cleanText = (value, limit) =>
    String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, limit);

//A stored paper image is a data-uri (see paperDataUri in shared/images.js),
//which is already the compact JPEG Gemini wants, so it is unpacked rather
//than decoded and encoded again.
function dataUriToInline(image) {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is.exec(
        String(image ?? '').trim()
    );

    if (!match) {
        return null;
    }

    return {
        mimeType: match[1].toLowerCase(),
        data: match[2].replace(/\s+/g, '')
    };
}

//What the model reported, clipped and de-duplicated. A page can be blurred,
//so a mistake with neither a question nor a correct answer is dropped rather
//than shown to the student as an empty bullet.
function normalizeReview(raw = {}) {
    const list = Array.isArray(raw.mistakes)
        ? raw.mistakes
        : [];

    const mistakes = list
        .slice(0, 20)
        .map((mistake) => ({
            number: cleanText(
                mistake?.number ??
                    mistake?.questionNumber,
                20
            ),

            question: cleanText(
                mistake?.question ??
                    mistake?.prompt,
                300
            ),

            yourAnswer: cleanText(
                mistake?.yourAnswer ??
                    mistake?.studentAnswer,
                200
            ),

            correctAnswer: cleanText(
                mistake?.correctAnswer ??
                    mistake?.answer,
                200
            ),

            note: cleanText(
                mistake?.note ?? mistake?.feedback,
                240
            )
        }))
        .filter(
            (mistake) =>
                mistake.question ||
                mistake.correctAnswer
        )
        //a question the model numbered keeps that number; one it did not
        //is numbered by its place in the list the student is shown
        .map((mistake, index) => ({
            ...mistake,
            number:
                mistake.number ||
                String(index + 1)
        }));

    const topics = [
        ...(Array.isArray(raw.topics) ? raw.topics : [])
    ]
        .map((topic) => cleanText(topic, 120))
        .concat(
            mistakes.map(
                (mistake) => mistake.question
            )
        )
        .filter(Boolean);

    return {
        mistakes,

        //short topics first, then the questions themselves, so a search query
        //is about the knowledge rather than a whole sentence
        topics: [
            ...new Set(topics)
        ].slice(0, 8),

        summary: cleanText(raw.summary, 400)
    };
}

//Read the pages that have never been read, and return everything known
//about the student's papers -- the reading just made and the readings
//already stored.
//
//Papers on the subjects the student is weakest in are read first, because
//that is where advice and videos were already pointed.
async function reviewMarkedPapers({
    studentId,
    studentName = '',
    weakSubjects = []
} = {}) {
    try {
        if (!studentId) {
            return [];
        }

        //metadata only: a term's pile of pages is several megabytes of
        //base64, and only the couple being read need the image
        const papers = await GradePaper.find({
            student: studentId
        })
            .select('subject term aiReview createdAt')
            .sort({ createdAt: 1 })
            .lean();

        if (papers.length === 0) {
            return [];
        }

        const weakRank = (subject) => {
            const index = weakSubjects.indexOf(
                String(subject || '')
            );

            return index === -1
                ? weakSubjects.length
                : index;
        };

        const chosen = papers
            .filter(
                (paper) => !paper.aiReview?.reviewedAt
            )
            .sort(
                (first, second) =>
                    weakRank(first.subject) -
                        weakRank(second.subject) ||
                    new Date(first.createdAt) -
                        new Date(second.createdAt)
            )
            .slice(0, MAX_SCAN_PER_MESSAGE);

        const byId = new Map();

        if (chosen.length > 0) {
            const withImages = await GradePaper.find({
                _id: {
                    $in: chosen.map(
                        (paper) => paper._id
                    )
                }
            })
                .select('image')
                .lean();

            withImages.forEach((paper) => {
                byId.set(String(paper._id), paper.image);
            });
        }

        //one page per call, so a failure belongs to one paper and a
        //transcription is never split between two photographs
        await Promise.all(
            chosen.map(async (paper) => {
                const image = dataUriToInline(
                    byId.get(String(paper._id))
                );

                if (!image) {
                    return;
                }

                try {
                    const raw =
                        await findPaperMistakes({
                            image,
                            subject: paper.subject,
                            term: paper.term,
                            studentName
                        });

                    const review = normalizeReview(raw);

                    await GradePaper.updateOne(
                        { _id: paper._id },
                        {
                            $set: {
                                aiReview: {
                                    reviewedAt:
                                        new Date(),
                                    mistakes:
                                        review.mistakes,
                                    topics: review.topics,
                                    summary:
                                        review.summary
                                }
                            }
                        }
                    );

                    paper.aiReview = {
                        ...review,
                        reviewedAt: new Date()
                    };
                } catch (error) {
                    //a page that cannot be read is skipped; the reading is
                    //retried on a later message because nothing was saved
                    console.error(
                        `Marked paper review failed for ${paper.subject} (${paper._id}):`,
                        error
                    );
                }
            })
        );

        return papers
            .filter(
                (paper) => paper.aiReview?.reviewedAt
            )
            .slice(-MAX_REVIEWS_FOR_CHAT)
            .map((paper) => ({
                subject: paper.subject,
                term: paper.term,
                createdAt: paper.createdAt,
                mistakes: paper.aiReview.mistakes || [],
                topics: paper.aiReview.topics || [],
                summary: paper.aiReview.summary || ''
            }));
    } catch (error) {
        console.error(
            'Marked paper lookup failed:',
            error
        );

        return [];
    }
}

//The wrong questions as one block of prompt text: the model is told exactly
//what the student got wrong so it can explain the idea behind each mistake.
function mistakeBlockForPrompt(reviews = []) {
    const lines = [];

    for (const review of reviews) {
        if (
            !review ||
            !review.subject ||
            (review.mistakes || []).length === 0
        ) {
            continue;
        }

        lines.push(
            `${review.subject} (${
                TERM_LABELS[review.term] || review.term
            }):`
        );

        for (const mistake of review.mistakes) {
            const parts = [
                `Q${mistake.number}: ${
                    mistake.question || 'question text not readable'
                }`
            ];

            if (mistake.yourAnswer) {
                parts.push(
                    `the student wrote: ${mistake.yourAnswer}`
                );
            }

            if (mistake.correctAnswer) {
                parts.push(
                    `correct answer: ${mistake.correctAnswer}`
                );
            }

            if (mistake.note) {
                parts.push(`why it is wrong: ${mistake.note}`);
            }

            lines.push(`- ${parts.join(' | ')}`);
        }
    }

    if (lines.length === 0) {
        return 'No marked paper has been read yet, so nothing is known about wrong answers on one.';
    }

    const block = lines.join('\n');

    return block.length > MAX_PROMPT_CHARS
        ? `${block.slice(0, MAX_PROMPT_CHARS)}...`
        : block;
}

//The text a video for this subject should be searched for: the topics behind
//the questions the student got wrong. Empty when the subject has no marked
//mistake, so the caller can fall back to the term's outline.
function mistakeTopicFor(reviews = [], subject) {
    const wanted = String(subject || '');

    const matching = reviews.filter(
        (review) =>
            review &&
            String(review.subject || '') === wanted
    );

    const clean = (topic) =>
        cleanText(topic, 120);

    //The model names short study topics for the mistakes, which is what a
    //search wants ("quadratic formula" rather than an exercise sentence).
    //The question text is only used for a review saved before topics
    //existed, so an old page still points somewhere useful.
    const shortTopics = matching
        .flatMap((review) => review.topics || [])
        .map(clean)
        .filter(Boolean);

    const questionTopics = matching
        .flatMap((review) =>
            (review.mistakes || []).flatMap(
                (mistake) => [
                    mistake.note,
                    mistake.question
                ]
            )
        )
        .map(clean)
        .filter(Boolean);

    return [
        ...new Set(
            shortTopics.length > 0
                ? shortTopics
                : questionTopics
        )
    ]
        .join(' ')
        .slice(0, 160)
        .trim();
}

//What the student is shown before the assistant's advice.
//
//Transcribed facts -- the question number, the answer that was written, the
//correction -- are listed here rather than left to the model, which can
//rephrase a number it only read about. The AI text that follows explains
//them.
function mistakeSummaryMarkdown(reviews = []) {
    const withMistakes = reviews.filter(
        (review) =>
            review &&
            review.subject &&
            (review.mistakes || []).length > 0
    );

    if (withMistakes.length === 0) {
        return reviews.length > 0
            ? 'Your marked papers were read and nothing was marked wrong on them.'
            : '';
    }

    const lines = [];
    let count = 0;

    for (const review of withMistakes) {
        lines.push(
            `**${review.subject} · ${
                TERM_LABELS[review.term] || review.term
            }**`
        );

        for (const mistake of review.mistakes) {
            if (count >= MAX_MISTAKES_FOR_CHAT) {
                break;
            }

            count += 1;

            const parts = [
                `Q${mistake.number} — ${
                    mistake.question || 'question'
                }`
            ];

            if (mistake.yourAnswer) {
                parts.push(
                    `you wrote: ${mistake.yourAnswer}`
                );
            }

            if (mistake.correctAnswer) {
                parts.push(
                    `correct: ${mistake.correctAnswer}`
                );
            }

            lines.push(`- ${parts.join(' · ')}`);
        }

        lines.push('');
    }

    const truncated = reviews
        .flatMap((review) => review.mistakes || [])
        .length > count;

    return [
        '**What went wrong in your marked papers**',
        '',
        ...lines,
        ...(truncated
            ? [
                `Only the first ${count} wrong answers are listed here.`
            ]
            : [])
    ]
        .join('\n')
        .trim();
}

module.exports = {
    dataUriToInline,
    normalizeReview,
    reviewMarkedPapers,
    mistakeBlockForPrompt,
    mistakeTopicFor,
    mistakeSummaryMarkdown
};
