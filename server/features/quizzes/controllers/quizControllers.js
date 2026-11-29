const QuizAttempt = require('../models/QuizAttempt');

const Note = require('../../notes/models/Note');

const User = require('../../users/models/userModels');

const ai = require('../../../shared/ai');

const {
    readObjectBuffer,
    getStorageDriver
} = require('../../../shared/storage');

const MAX_AI_DOCUMENT_BYTES = 12 * 1024 * 1024;
const MAX_LESSON_TEXT = 200000;

const {
    quizXp
} = require('../../../shared/xp');

const {
    findAccessibleMaterialById
} = require('../../materials/controllers/materialControllers');

const {
    ensureMaterialText
} = require('../../materials/materialText');

const LessonMaterial =
    require('../../materials/models/LessonMaterial');

const { sliceAt } = require('../../../shared/textSlices');

const {
    cleanAskedQuestions,
    excludeAskedQuestions
} = require('../../../shared/studyQuestions');

function currentUserId(req) {
    return req.user?._id || req.user?.id;
}

//the questions as the browser may see them: with the answers stripped,
//because the score has to be decided by the server
function publicQuestions(attempt) {
    return attempt.questions.map((question) => ({
        question: question.question,
        options: question.options
    }));
}

//an AI failure is reported as 502 (a missing API key keeps its own 500),
//matching the notes assistant
function sendAiError(res, error) {
    console.error('Quiz generation error:', error);

    return res
        .status(error.status || 502)
        .json({
            message:
                'The AI assistant is currently unavailable',

            error: error.message
        });
}

//The source a quiz was built from, read back on the server only: the note's
//own text, or the lesson's stored text. A source deleted since the quiz was
//generated answers with nothing, which the explainer treats as "explain
//from general knowledge".
async function sourceTextFor(attempt) {
    try {
        if (attempt.material) {
            const material =
                await LessonMaterial.findById(
                    attempt.material
                ).select('extractedText');

            return String(
                material?.extractedText || ''
            );
        }

        const note = await Note.findOne({
            _id: attempt.note,
            user: attempt.user
        }).select('extractedText');

        return String(note?.extractedText || '');

    } catch (error) {
        console.error(
            'Unable to read the quiz source:',
            error
        );

        return '';
    }
}

//Explain the marked answers from the material the quiz came from. Best
//effort: the score is already recorded, so a model outage leaves the
//explanations empty and the review still shows what was right.
async function writeExplanations(attempt) {
    if (!process.env.GEMINI_API_KEY) {
        return;
    }

    try {
        const explanations = await ai.explainQuizAnswers({
            sourceText: await sourceTextFor(attempt),

            questions: attempt.questions.map((question) => ({
                question: question.question,
                options: question.options,
                correctAnswer: question.correctAnswer
            }))
        });

        if (!explanations.some(Boolean)) {
            return;
        }

        attempt.questions.forEach((question, index) => {
            question.explanation =
                explanations[index] || '';
        });

        await attempt.save();

    } catch (error) {
        console.error(
            'Quiz explanation error:',
            error
        );
    }
}

//resolve one of the student's own notes into the text, the field the
//attempt stores and the fields the response names. Answers the request and
//returns null when the note cannot be used.
async function loadNoteSource(req, res, noteId) {
    let note;

    try {
        note = await Note.findOne({
            _id: noteId,
            user: currentUserId(req)
        });

    } catch {
        res.status(400).json({
            message: 'That note id is not valid'
        });

        return null;
    }

    if (!note) {
        res.status(404).json({
            message: 'Note not found'
        });

        return null;
    }

    return {
        text: note.extractedText,
        title: note.title,
        fields: { note: note._id },
        response: {
            note: note._id,
            noteTitle: note.title
        }
    };
}

//resolve a lesson the student is allowed to see (the lookup is
//grade-scoped, so a student can only build a quiz for their own grade) and
//answer the request when it cannot be used.
async function loadLessonSource(req, res) {
    let material;

    try {
        material = await findAccessibleMaterialById(
            req,
            req.body.materialId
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

    //a lesson whose PDF held no readable text has nothing to build a quiz
    //from, which is worth saying plainly. One that was never read -- a
    //teacher's upload from before the read existed, or a photo whose read
    //failed -- is read here first, so a course lesson is not refused for a
    //failure that has already been fixed once.
    const text = await ensureMaterialText(material);

    let finalText = text;

    //Only an unstamped row (a read that never finished) is retried; one
    //already stamped as empty is an image-only PDF, and asking the model
    //again would spend the same call for the same answer.
    if (!text && !material.textExtractedAt) {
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
                    finalText = fallbackText.slice(
                        0,
                        MAX_LESSON_TEXT
                    );
                    material.extractedText = finalText;
                    material.textExtractedAt = new Date();
                    await material.save();
                }
            }
        } catch (fallbackError) {
            console.warn(
                'Fallback lesson text extraction failed:',
                fallbackError.message
            );
        }
    }

    if (!finalText) {
        res.status(400).json({
            message:
                'This lesson has no readable text for the AI assistant'
        });

        return null;
    }

    return {
        text: finalText,
        title: material.title,
        fields: { material: material._id },
        response: {
            material: material._id,
            materialTitle: material.title
        }
    };
}

//Generate a quiz from one of the student's own notes, or from a lesson
//PDF, and store it so the answers stay on the server until the attempt is
//submitted.
exports.createQuizAttempt = async (req, res) => {
    try {
        const { noteId, materialId } = req.body;

        //the message keeps naming noteId: that is the original endpoint,
        //and a request with neither id is a caller mistake either way
        if (!noteId && !materialId) {
            return res.status(400).json({
                message: 'noteId is required'
            });
        }

        const source = materialId
            ? await loadLessonSource(req, res)
            : await loadNoteSource(req, res, noteId);

        if (!source) {
            return;
        }

        //A note can hold no text at all; the lesson loader already
        //refuses one that holds none.
        const sourceText = String(
            source.text || ''
        ).trim();

        if (!sourceText) {
            return res.status(400).json({
                message:
                    'This source has no readable text for the AI assistant'
            });
        }

        const askedQuestions = cleanAskedQuestions(
            req.body?.askedQuestions
        );

        //one slice, not the whole document: the client works through the
        //source, and totalSlices tells it how many there are
        const {
            text,
            sliceIndex,
            totalSlices
        } = sliceAt(
            sourceText,
            req.body?.sliceIndex
        );

        let questions;

        try {
            questions = excludeAskedQuestions(
                await ai.generateQuiz(text, {
                    askedQuestions
                }),
                askedQuestions
            );

        } catch (error) {
            return sendAiError(res, error);
        }

        //Everything this slice could offer has been asked already. The
        //client moves to the next slice on a 409.
        if (questions.length === 0) {
            return res.status(409).json({
                message:
                    'No new questions left on this slice. Try the next slice.'
            });
        }

        const attempt = await QuizAttempt.create({
            user: currentUserId(req),

            ...source.fields,

            //kept so the history view can name the quiz without a lookup
            sourceTitle: source.title,

            questions
        });

        return res.status(201).json({
            message: 'Quiz generated',

            attempt: {
                _id: attempt._id,

                ...source.response,

                total: questions.length,
                sliceIndex,
                totalSlices,
                questions: publicQuestions(attempt)
            }
        });

    } catch (error) {
        console.error(
            'Create quiz attempt error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to build that quiz'
        });
    }
};

//grade the submitted answers and credit only the XP that has not already
//been earned for this note or lesson
exports.submitQuizAttempt = async (req, res) => {
    try {
        const { answers } = req.body;

        if (!Array.isArray(answers)) {
            return res.status(400).json({
                message:
                    'An array of answers is required'
            });
        }

        let attempt;

        try {
            attempt = await QuizAttempt.findOne({
                _id: req.params.id,
                user: currentUserId(req)
            });

        } catch {
            return res.status(400).json({
                message: 'That quiz id is not valid'
            });
        }

        if (!attempt) {
            return res.status(404).json({
                message: 'Quiz not found'
            });
        }

        //one graded attempt per generated quiz, so replaying the same
        //quiz id can never pay out twice
        if (attempt.submittedAt) {
            return res.status(409).json({
                message:
                    'That quiz has already been submitted'
            });
        }

        const studentId = currentUserId(req);

        //the answers that were stored with the quiz decide the score,
        //never anything the request claims
        const results = attempt.questions.map(
            (question, index) => {
                const given =
                    typeof answers[index] === 'string'
                        ? answers[index]
                        : null;

                return {
                    correct:
                        given !== null &&
                        given ===
                            question.correctAnswer,

                    given,

                    correctAnswer:
                        question.correctAnswer
                };
            }
        );

        const correct = results.filter(
            (result) => result.correct
        ).length;

        const earned = quizXp(correct);

        //The quota is per source: a lesson's quiz and a note's quiz are
        //scored separately, so an earlier lesson attempt can never cap a
        //note attempt. Within a source, retaking only pays the
        //difference over the best result so far.
        const sourceFilter = attempt.material
            ? { material: attempt.material }
            : { note: attempt.note };

        const best = await QuizAttempt.findOne({
            _id: { $ne: attempt._id },
            user: studentId,

            ...sourceFilter,

            submittedAt: { $ne: null }
        }).sort({ xpAwarded: -1 });

        const bestSoFar = Number(best?.xpAwarded) || 0;

        const awarded = Math.max(
            0,
            earned - bestSoFar
        );

        attempt.correct = correct;
        attempt.xpAwarded = earned;
        attempt.submittedAt = new Date();

        await attempt.save();

        //Each answer is explained now, from the note or lesson the quiz
        //was built from. It runs after the score is stored, so a slow or
        //unavailable model can only make the explanations late, never the
        //mark wrong.
        await writeExplanations(attempt);

        //failing to credit XP must not fail the submission: the score is
        //already recorded
        if (awarded > 0) {
            try {
                await User.findByIdAndUpdate(
                    studentId,
                    {
                        $inc: { xp: awarded }
                    },
                    {
                        new: true
                    }
                );

            } catch (error) {
                console.error(
                    'Unable to award quiz XP:',
                    error
                );
            }
        }

        return res.status(200).json({
            message: 'Quiz submitted',
            correct,
            total: attempt.questions.length,
            xpAwarded: awarded,

            //the mark and the answer are what the review draws; the
            //explanation is the AI's "why", empty when it could not be
            //written
            results: results.map((result, index) => ({
                ...result,

                explanation:
                    attempt.questions[index]
                        ?.explanation || ''
            }))
        });

    } catch (error) {
        console.error(
            'Submit quiz attempt error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to submit that quiz'
        });
    }
};

//the student's graded attempts, newest first, for the history list.
//Unsubmitted attempts are left out: they have no score yet.
//
//Only the note is populated: a lesson's title is already stored on the
//attempt as sourceTitle, so the history needs no second lookup.
exports.listQuizAttempts = async (req, res) => {
    try {
        const attempts = await QuizAttempt.find({
            user: currentUserId(req),
            submittedAt: { $ne: null }
        })
            .sort({ submittedAt: -1 })
            .populate('note', 'title');

        return res.status(200).json({
            attempts: attempts.map((attempt) => {
                //a lesson quiz names the lesson, a note quiz the note
                const isLesson = Boolean(
                    attempt.material
                );

                return {
                    _id: attempt._id,

                    noteId:
                        attempt.note?._id || null,

                    materialId:
                        attempt.material || null,

                    noteTitle: isLesson
                        ? ''
                        : attempt.note?.title ||
                          'Deleted note',

                    materialTitle: isLesson
                        ? attempt.sourceTitle ||
                          'Deleted lesson'
                        : '',

                    correct: attempt.correct,
                    total: attempt.questions.length,
                    xpAwarded: attempt.xpAwarded,
                    submittedAt: attempt.submittedAt
                };
            })
        });

    } catch (error) {
        console.error(
            'List quiz attempts error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load your quiz results'
        });
    }
};
