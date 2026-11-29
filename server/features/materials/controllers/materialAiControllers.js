//The lesson AI assistant: chat, summary and flashcards grounded in the
//text of one lesson PDF.
//
//The text was read once at upload time and stored on the material, so
//these endpoints never touch storage or parse a PDF again. The same
//shared/ai.js helpers the notes assistant uses are reused here, which is
//why there is only one place that knows how to talk to Gemini.

const Chat = require('../../chat/models/Chat');

const ai = require('../../../shared/ai');

const { sliceAt } = require('../../../shared/textSlices');

const {
    cleanAskedQuestions,
    excludeAskedQuestions
} = require('../../../shared/studyQuestions');

const {
    findAccessibleMaterialById
} = require('./materialControllers');

const {
    ensureMaterialText
} = require('../materialText');

const {
    readObjectBuffer,
    getStorageDriver
} = require('../../../shared/storage');

const MAX_AI_DOCUMENT_BYTES = 12 * 1024 * 1024;
const MAX_LESSON_TEXT = 200000;

const MAX_QUESTION_LENGTH = 1000;

function currentUserId(req) {
    return req.user?._id || req.user?.id;
}

//the lesson's text, or '' when the PDF held none
function lessonText(material) {
    return String(material?.extractedText || '').trim();
}

//Resolve the lesson named by the URL, scoped to what this user may see (a
//student only ever reaches their own grade), and answer the request itself
//when it cannot be used. Returns null once a response has been sent.
async function loadLesson(req, res) {
    let material;

    try {
        material = await findAccessibleMaterialById(
            req,
            req.params.id
        );

    } catch {
        res.status(400).json({
            message: 'That lesson id is not valid'
        });

        return null;
    }

    if (!material) {
        res.status(404).json({
            message: 'Lesson not found'
        });

        return null;
    }

    //an image-only PDF has no text, so the assistant has nothing to read.
    //Saying so is more useful than a generic failure.
    //
    //A file that was never read -- uploaded before the read existed, or a
    //photo whose read failed at the time -- is read now, so the assistant
    //works on the first try rather than pointing the student at a warning.
    const text = await ensureMaterialText(material);

    //A read that finished with no text is stamped, so this only runs when
    //the read never completed (an unstamped row) -- an image-only PDF is
    //not sent to the model again on every request.
    if (!text && !material.textExtractedAt) {
        //The read did not finish. Try one pass with the document
        //transcription before giving up: sometimes the local parser misses
        //a text layer that the model picks up.
        try {
            const buffer = await readObjectBuffer(
                material.storageKey,
                getStorageDriver()
            );

            if (buffer.length <= MAX_AI_DOCUMENT_BYTES) {
                const fallbackText = await ai.transcribeDocument({
                    data: buffer.toString('base64'),
                    mimeType: 'application/pdf'
                });

                if (fallbackText && fallbackText.trim()) {
                    material.extractedText = fallbackText.slice(
                        0,
                        MAX_LESSON_TEXT
                    );
                    material.textExtractedAt = new Date();
                    await material.save();
                    return material;
                }
            }
        } catch (fallbackError) {
            console.warn(
                'Fallback lesson text extraction failed:',
                fallbackError.message
            );
        }
    }

    if (!text && !(await ensureMaterialText(material))) {
        res.status(400).json({
            message:
                'This lesson has no readable text for the AI assistant'
        });

        return null;
    }

    return material;
}

//upstream AI failures are reported as 502; a missing API key keeps its
//own (500) status
function sendAiError(res, label, error) {
    console.error(`${label} error:`, error);

    return res
        .status(error.status || 502)
        .json({
            message:
                'The AI assistant is currently unavailable',

            error: error.message
        });
}

//summary -> bullet points, for a quick recap of the lesson
exports.generateSummary = async (req, res) => {
    const material = await loadLesson(req, res);

    if (!material) {
        return;
    }

    try {
        const summary = await ai.generateSummary(
            lessonText(material)
        );

        return res.status(200).json({
            message: 'Summary generated',
            summary
        });

    } catch (error) {
        return sendAiError(
            res,
            'Lesson summary',
            error
        );
    }
};

//question -> answer, grounded in this lesson
exports.askQuestion = async (req, res) => {
    try {
        const question = (
            req.body.question || ''
        ).trim();

        if (!question) {
            return res.status(400).json({
                message: 'A question is required'
            });
        }

        if (question.length > MAX_QUESTION_LENGTH) {
            return res.status(400).json({
                message:
                    `Your question must be less than ${MAX_QUESTION_LENGTH} characters`
            });
        }

        const material = await loadLesson(req, res);

        if (!material) {
            return;
        }

        const answer = await ai.askQuestion(
            lessonText(material),
            question
        );

        //saving the history must not cost the student the answer
        try {
            await Chat.create({
                user: currentUserId(req),
                question,
                answer
            });

        } catch (error) {
            console.error(
                'Unable to save chat history:',
                error
            );
        }

        return res.status(200).json({
            message: 'Answer generated',
            answer,
            materialId: material._id
        });

    } catch (error) {
        return sendAiError(
            res,
            'Lesson question',
            error
        );
    }
};

//flashcards -> [{ question, answer }]
//
//One slice of the lesson, exactly like the notes generator: the client
//works through the slices and sends back the questions already asked.
exports.generateFlashcards = async (req, res) => {
    const material = await loadLesson(req, res);

    if (!material) {
        return;
    }

    try {
        const askedQuestions = cleanAskedQuestions(
            req.body?.askedQuestions
        );

        const {
            text,
            sliceIndex,
            totalSlices
        } = sliceAt(
            lessonText(material),
            req.body?.sliceIndex
        );

        const flashcards = excludeAskedQuestions(
            await ai.generateFlashcards(text, {
                askedQuestions
            }),
            askedQuestions
        );

        if (flashcards.length === 0) {
            return res.status(409).json({
                message:
                    'No new flashcards left on this slice. Try the next slice.'
            });
        }

        return res.status(200).json({
            message: 'Flashcards generated',
            flashcards,
            sliceIndex,
            totalSlices
        });

    } catch (error) {
        return sendAiError(
            res,
            'Lesson flashcards',
            error
        );
    }
};
