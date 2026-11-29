//The parts of a lesson the AI recognised, and the per-question assistant.
//
//The chat itself is kept in the student's sessionStorage (one conversation
//per clicked item), so these endpoints stay stateless: the ask route returns
//an answer, and nothing about the conversation is stored on the server.

const LessonSection = require('../models/LessonSection');

const ai = require('../../../shared/ai');

const {
    findAccessibleMaterialById
} = require('./materialControllers');

const {
    isSectionExtractionRunning,
    scheduleSectionExtraction
} = require('../sectionExtraction');

const MAX_TITLE_CHARS = 200;
const MAX_QUESTION_CHARS = 1000;

function currentUserId(req) {
    return req.user?._id || req.user?.id;
}

function toSectionSummary(section) {
    return {
        _id: section._id,
        kind: section.kind,
        title: section.title,
        text: section.text,
        page: section.page,
        order: section.order,
        options: (section.options || []).map(
            (option) => ({
                label: option.label || '',
                text: option.text || ''
            })
        )
    };
}

async function loadSections(materialId) {
    return LessonSection.find({
        material: materialId
    }).sort({ order: 1, page: 1 });
}

//Whether the lesson has text the assistant can read. The text itself never
//reaches the browser; only this derived flag does.
function hasLessonText(material) {
    return Boolean(
        String(material?.extractedText || '').trim()
    );
}

//Kick off a scan for a lesson that has never been scanned, or one whose
//background job was lost with a restart. 'failed' is not retried here: an
//admin can deliberately re-scan from the library.
function ensureSectionsStarted(material) {
    if (!hasLessonText(material)) {
        return 'none';
    }

    if (isSectionExtractionRunning(material._id)) {
        return 'pending';
    }

    const status = material.sectionsStatus || 'none';

    if (status === 'none' || status === 'pending') {
        scheduleSectionExtraction(material._id);

        return 'pending';
    }

    return status;
}

//GET /materials/:id/sections
//
//Available to everyone who can open the lesson. A legacy PDF is recognised
//the first time this is called, which is what makes existing lessons get
//click targets without an admin touching each one.
exports.listSections = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterialById(
                req,
                req.params.id
            );

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const status = ensureSectionsStarted(material);

        const sections = await loadSections(
            material._id
        );

        return res.status(200).json({
            sections: sections.map(toSectionSummary),
            status,
            sectionsExtractedAt:
                material.sectionsExtractedAt || null,
            total: sections.length
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('List lesson sections error:', error);

        return res.status(500).json({
            message: "Unable to load this lesson's sections"
        });
    }
};

//POST /materials/:id/sections/:sectionId/ask
//
//The answer is grounded in the clicked item plus the rest of the lesson,
//and falls back to general knowledge when the lesson does not cover the
//question. The lesson text stays on the server.
exports.askSectionQuestion = async (req, res) => {
    try {
        const question = String(
            req.body?.question ?? ''
        ).trim();

        if (!question) {
            return res.status(400).json({
                message: 'Ask a question first'
            });
        }

        if (question.length > MAX_QUESTION_CHARS) {
            return res.status(400).json({
                message: `A question can be at most ${MAX_QUESTION_CHARS} characters`
            });
        }

        const material =
            await findAccessibleMaterialById(
                req,
                req.params.id
            );

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const section = await LessonSection.findOne({
            _id: req.params.sectionId,
            material: material._id
        });

        if (!section) {
            return res.status(404).json({
                message: 'That section was not found in this lesson'
            });
        }

        //The other recognised items are a compact map of the whole lesson,
        //which matters for a long PDF whose stored text is clipped before
        //it reaches the model. They come before the full text so the
        //lesson's own structure survives that clip.
        const siblings = await LessonSection.find({
            material: material._id,
            _id: { $ne: section._id }
        }).sort({ order: 1 });

        const lessonContext = [
            siblings
                .map(
                    (item) =>
                        `${item.title}\n${item.text}`
                )
                .join('\n\n'),

            String(material.extractedText || '')
        ]
            .filter(Boolean)
            .join('\n\n');

        let answer;

        try {
            answer = await ai.askSectionQuestion({
                section: {
                    kind: section.kind,
                    title: section.title,
                    text: section.text,
                    options: (section.options || []).map(
                        (option) => ({
                            label: option.label || '',
                            text: option.text || ''
                        })
                    )
                },

                lessonContext,

                question
            });
        } catch (error) {
            console.error(
                'Lesson section question error:',
                error
            );

            return res
                .status(error.status || 502)
                .json({
                    message:
                        error.status === 500
                            ? 'Unable to answer that question'
                            : 'The AI assistant is currently unavailable',

                    error: error.message
                });
        }

        return res.status(200).json({
            answer,

            //echoed so a client with several popovers open cannot mix up
            //the replies
            sectionId: String(section._id),
            askedBy: currentUserId(req)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That section id is not valid'
            });
        }

        console.error(
            'Lesson section question error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to answer that question'
        });
    }
};

//PUT /materials/:id/sections/:sectionId (admin or the course's teacher)
exports.renameSection = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterialById(
                req,
                req.params.id
            );

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const title = String(
            req.body?.title ?? ''
        ).trim();

        if (!title) {
            return res.status(400).json({
                message: 'A title is required'
            });
        }

        if (title.length > MAX_TITLE_CHARS) {
            return res.status(400).json({
                message: `A title can be at most ${MAX_TITLE_CHARS} characters`
            });
        }

        const section = await LessonSection.findOne({
            _id: req.params.sectionId,
            material: material._id
        });

        if (!section) {
            return res.status(404).json({
                message: 'That section was not found in this lesson'
            });
        }

        section.title = title;

        await section.save();

        return res.status(200).json({
            message: 'Section renamed',
            section: toSectionSummary(section)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That section id is not valid'
            });
        }

        console.error('Rename lesson section error:', error);

        return res.status(500).json({
            message: 'Unable to rename that section'
        });
    }
};

//POST /materials/:id/sections/:sectionId/merge (admin or the course's
//teacher)
//
//Fold one item into another. The target keeps its title and page and takes
//the source's text; questions merged into a section make the target a
//section. Chats are client-side, so there is nothing else to repoint.
exports.mergeSections = async (req, res) => {
    try {
        const into = String(
            req.body?.into ?? ''
        ).trim();

        if (!into) {
            return res.status(400).json({
                message: 'Choose the section to merge into'
            });
        }

        if (into === String(req.params.sectionId)) {
            return res.status(400).json({
                message: 'Choose two different sections'
            });
        }

        const material =
            await findAccessibleMaterialById(
                req,
                req.params.id
            );

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const materialId = material._id;

        const [source, target] = await Promise.all([
            LessonSection.findOne({
                _id: req.params.sectionId,
                material: materialId
            }),

            LessonSection.findOne({
                _id: into,
                material: materialId
            })
        ]);

        if (!source || !target) {
            return res.status(404).json({
                message: 'That section was not found in this lesson'
            });
        }

        target.text = [target.text, source.text]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, 4000);

        if (target.page == null) {
            target.page = source.page;
        }

        if (source.kind === 'section') {
            target.kind = 'section';
        }

        //A section has no answer choices. For two merged questions, keep
        //the target's own options and only adopt the source's when it had
        //none, so the chooser still points at this question's choices.
        if (target.kind === 'section') {
            target.options = [];
        } else if (target.options.length === 0) {
            target.options = source.options || [];
        }

        await target.save();
        await source.deleteOne();

        //re-number the remaining rows so order stays a clean sequence
        const remaining = await loadSections(materialId);

        if (remaining.length > 0) {
            await LessonSection.bulkWrite(
                remaining.map((section, index) => ({
                    updateOne: {
                        filter: { _id: section._id },
                        update: { $set: { order: index } }
                    }
                }))
            );
        }

        const sections = await loadSections(materialId);

        return res.status(200).json({
            message: 'Sections merged',
            sections: sections.map(toSectionSummary)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That section id is not valid'
            });
        }

        console.error('Merge lesson sections error:', error);

        return res.status(500).json({
            message: 'Unable to merge those sections'
        });
    }
};

//POST /materials/:id/sections/rescan (admin or the course's teacher)
//
//Discard nothing until the new scan succeeds: the old rows stay in place
//while it runs, so a provider outage does not leave the lesson with no
//click targets.
exports.rescanSections = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterialById(
                req,
                req.params.id
            );

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        if (!hasLessonText(material)) {
            return res.status(400).json({
                message:
                    'This lesson has no readable text to scan. Use Read with AI first.'
            });
        }

        material.sectionsStatus =
            isSectionExtractionRunning(material._id)
                ? 'pending'
                : 'none';

        await material.save();

        scheduleSectionExtraction(material._id);

        return res.status(202).json({
            message:
                'Scanning this lesson. The new sections will appear shortly.',
            status: 'pending'
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Rescan lesson sections error:', error);

        return res.status(500).json({
            message: 'Unable to scan that lesson'
        });
    }
};
