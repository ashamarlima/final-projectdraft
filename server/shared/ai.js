//Gemini-backed AI helpers used by the notes assistant.
//
//The project already talks to Gemini through the REST API (see
//controllers/aiController.js); this module reuses the same
//GEMINI_API_KEY / GEMINI_MODEL setup so there is only one AI
//provider to configure.

const {
    cleanAskedQuestions
} = require('./studyQuestions');

const DEFAULT_MODEL = 'gemini-2.5-flash-lite';

//How much of a document reaches the model. A lesson PDF can hold far more
//text than one request can usefully carry (and than is worth paying for),
//so the context is clipped here, in the single place every caller shares.
const MAX_CONTEXT_CHARS = 24000;

const GEMINI_URL = (model) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

//thrown when the model answered with no text at all. Exported so a
//caller can recognise that specific case by name instead of matching
//on the message.
const EMPTY_REPLY_MESSAGE =
    'Gemini returned an empty response';

//how long one request may take before it is abandoned
const REQUEST_TIMEOUT_MS = 20000;

//Gemini regularly answers a burst of traffic with "currently experiencing
//high demand" (a 503), which is worth trying again. Measurements against
//the live API show such a burst lasting well over half a minute, which no
//sane in-request budget can sit out, so the wait between attempts doubles
//(a short blip is ridden out here) and a longer outage is left to the
//re-read path instead -- see rereadMaterialText in the materials
//controller, which reads a lesson again from the stored PDF.
const MAX_ATTEMPTS = 4;
const RETRY_BASE_DELAY_MS = 400;
const RETRY_MAX_DELAY_MS = 4000;

//how long to wait before attempt `attempt` again: 400ms, 800ms, 1.6s, ...
//up to the cap, with a little jitter so simultaneous requests do not
//retry in lockstep
function retryDelay(attempt) {
    const backoff = Math.min(
        RETRY_BASE_DELAY_MS * 2 ** (attempt - 1),
        RETRY_MAX_DELAY_MS
    );

    return Math.round(backoff * (0.75 + Math.random() * 0.5));
}

//429 is "too many requests" and 5xx is the provider having a bad time.
//Anything else (a bad request, an invalid key, a safety block) will fail
//the same way every time, so it is not retried.
const isTransientStatus = (status) =>
    status === 429 ||
    (status >= 500 && status <= 504);

const wait = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

//Reading a page of handwriting takes the model far longer than answering
//a short question does, so the vision call gets its own budget.
const VISION_TIMEOUT_MS = 45000;

//the head of a document, trimmed, for use as model context
function clipContext(text) {
    const value = String(text ?? '').trim();

    return value.length > MAX_CONTEXT_CHARS
        ? value.slice(0, MAX_CONTEXT_CHARS)
        : value;
}

//The questions this student has already been asked, as a prompt block.
//The controller filters the reply too: an instruction is not a guarantee.
//The list is capped because the whole block travels with every request.
function askedQuestionsBlock(askedQuestions) {
    const questions = cleanAskedQuestions(
        askedQuestions
    ).slice(0, 40);

    if (questions.length === 0) {
        return '';
    }

    return (
        'The student has already been asked the questions below. ' +
        'Do not ask them again, and do not rephrase them:\n' +
        questions
            .map((question) => `- ${question}`)
            .join('\n') +
        '\n\n'
    );
}

//read the key lazily so a missing key is a request error, not a
//crash while the module is being loaded
function getApiKey() {
    const key = process.env.GEMINI_API_KEY;

    if (!key) {
        const error = new Error(
            'GEMINI_API_KEY is missing from the .env file'
        );

        //a missing key is a server misconfiguration, not an
        //upstream failure
        error.status = 500;

        throw error;
    }

    return key;
}

//single place that knows the Gemini request/response shape
async function callGemini({
    prompt,
    systemInstruction,

    //{ data: base64, mimeType } to send an image alongside the prompt,
    //which is how an upload that arrived as a photo is read
    image = null,

    temperature = 0.4,
    maxOutputTokens = 9999,
    timeoutMs = REQUEST_TIMEOUT_MS,
    json = false
}) {
    const model =
        process.env.GEMINI_MODEL || DEFAULT_MODEL;

    //built once, because a retry sends exactly the same request again
    const request = {
        method: 'POST',

        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': getApiKey()
        },

        body: JSON.stringify({
            systemInstruction: {
                parts: [
                    {
                        text: systemInstruction
                    }
                ]
            },

            contents: [
                {
                    role: 'user',
                    parts: [
                        //the image travels with the question, so the
                        //model can read it
                        ...(image
                            ? [
                                {
                                    inlineData: {
                                        mimeType:
                                            image.mimeType,
                                        data: image.data
                                    }
                                }
                            ]
                            : []),

                        {
                            text: prompt
                        }
                    ]
                }
            ],

            generationConfig: {
                temperature,
                maxOutputTokens,

                //ask Gemini for pure JSON on the structured calls
                ...(json
                    ? {
                        responseMimeType:
                            'application/json'
                    }
                    : {})
            }
        })
    };

    let response;
    let data;

    for (
        let attempt = 1;
        attempt <= MAX_ATTEMPTS;
        attempt++
    ) {
        response = await fetch(GEMINI_URL(model), {
            ...request,
            signal: AbortSignal.timeout(timeoutMs)
        });

        //a body that is not JSON (an error page, say) is not fatal here:
        //the status below is what decides
        data = await response
            .json()
            .catch(() => null);

        if (response.ok) {
            break;
        }

        const canRetry =
            isTransientStatus(response.status) &&
            attempt < MAX_ATTEMPTS;

        if (!canRetry) {
            //The provider's own status is kept on the error as
            //`upstreamStatus` so a caller that wants to can pass it
            //through (the student chat does, so a quota error stays a
            //429). `status` is left free for "our fault" errors, which
            //is what the other AI endpoints report as a 502.
            throw Object.assign(
                new Error(
                    data?.error?.message ||
                        `Gemini request failed with status ${response.status}`
                ),
                { upstreamStatus: response.status }
            );
        }

        console.warn(
            `Gemini answered ${response.status}; retrying (attempt ${attempt} of ${MAX_ATTEMPTS})`
        );

        await wait(retryDelay(attempt));
    }

    if (!response.ok) {
        //unreachable: the loop either breaks on success or throws
        throw new Error('Gemini request failed');
    }

    const text = (
        data?.candidates?.[0]?.content?.parts || []
    )
        .map((part) => part.text || '')
        .join('')
        .trim();

    if (!text) {
        throw new Error(EMPTY_REPLY_MESSAGE);
    }

    return text;
}

//models sometimes wrap JSON in ```json fences; strip them before parsing
const stripJsonFences = (text) =>
    text
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();

//single JSON value (object). generateFlashcards and generateQuiz use the
//array variant below; the meeting extractor needs its object counterpart.
function parseJsonObject(text) {
    let parsed;

    try {
        parsed = JSON.parse(stripJsonFences(text));
    } catch {
        throw new Error('The AI returned invalid JSON');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('The AI returned invalid JSON');
    }

    return parsed;
}

//models sometimes wrap JSON in ```json fences; strip them and
//fail loudly if the result still is not a JSON array
function parseJsonArray(text) {
    const cleaned = text
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();

    let parsed;

    try {
        parsed = JSON.parse(cleaned);
    } catch {
        throw new Error('The AI returned invalid JSON');
    }

    if (!Array.isArray(parsed)) {
        throw new Error('The AI returned invalid JSON');
    }

    return parsed;
}

//summary -> 3-5 bullet points as plain text
async function generateSummary(text) {
    return callGemini({
        systemInstruction:
            'You summarise study notes for students. Be accurate and concise.',

        prompt:
            'Summarise the study notes below as 3 to 5 bullet points. ' +
            'Start every bullet with "- " and use no other markdown. ' +
            'Reply with the bullets only.\n\n' +
            `Notes:\n${clipContext(text)}`,

        temperature: 0.3,
        maxOutputTokens: 600
    });
}

//question -> answer, grounded in the note text when it is provided
async function askQuestion(context, question) {
    const hasContext =
        typeof context === 'string' &&
        context.trim().length > 0;

    const systemInstruction = hasContext
        ? 'You are a study assistant. Answer using the study notes provided. ' +
          'If the notes do not cover the answer, say so briefly, then answer ' +
          'from general knowledge.'
        : 'You are a study assistant. Answer the question clearly using ' +
          'general knowledge.';

    const prompt = hasContext
        ? `Study notes:\n${clipContext(
            context
        )}\n\nQuestion:\n${question}`
        : `Question:\n${question}`;

    return callGemini({
        systemInstruction,
        prompt,
        temperature: 0.4,
        maxOutputTokens: 700
    });
}

//flashcards -> [{ question, answer }]
//
//`askedQuestions` is the negative history: the questions this student has
//already been asked from the same source.
async function generateFlashcards(
    text,
    { askedQuestions = [] } = {}
) {
    const raw = await callGemini({
        systemInstruction:
            'You turn study notes into flashcards for revision.',

        prompt:
            askedQuestionsBlock(askedQuestions) +
            'Create 8 to 12 flashcards from the notes below. ' +
            'Return ONLY a JSON array where each item is ' +
            '{"question": "...", "answer": "..."}. ' +
            'Do not wrap the JSON in commentary.\n\n' +
            `Notes:\n${clipContext(text)}`,

        temperature: 0.4,
        maxOutputTokens: 1500,
        json: true
    });

    const cards = parseJsonArray(raw)
        .map((card) => ({
            question: String(card.question ?? '').trim(),
            answer: String(card.answer ?? '').trim()
        }))
        .filter(
            (card) => card.question && card.answer
        );

    if (cards.length === 0) {
        throw new Error(
            'The AI did not return any usable flashcards'
        );
    }

    return cards;
}

//Read an uploaded page with the model: transcribe the words in it and
//describe anything that is not text, so a lesson or a note that arrived as
//a photo still has something for the assistant to answer from.
//
//The same helper serves an image and a document, because Gemini takes both
//the same way -- inline data with a mime type -- and only the wording of
//the instruction differs.
async function transcribe(
    { data, mimeType },
    { source, instruction, prompt, failureMessage }
) {
    try {
        return await callGemini({
            systemInstruction: instruction,
            prompt,
            image: { data, mimeType },

            //Transcription is a reading task, so there is no room for
            //creative variation.
            temperature: 0.1,

            //a photographed page can hold a great deal of text
            maxOutputTokens: 4000,

            timeoutMs: VISION_TIMEOUT_MS
        });

    } catch (error) {
        console.error(
            `${source} transcription failed:`,
            error
        );

        //A caller has nothing useful to do with the provider's own
        //message (quota, timeout, a safety block), so it gets one clear
        //sentence instead; the detail is in the log above. A missing API
        //key keeps its 500, because that is our misconfiguration, while
        //anything else is the provider being unavailable -- the 502 the
        //other AI endpoints report.
        const failure = new Error(failureMessage);

        failure.status = error.status || 502;

        throw failure;
    }
}

const IMAGE_INSTRUCTION =
    'You transcribe study material from images for students. ' +
    'Reproduce every readable word exactly as it appears, keeping the reading order. ' +
    'Describe any diagram, graph, table or figure in words, and label each description clearly. ' +
    'Add nothing else: no advice, no summary of your own, no commentary.';

//a lesson or a note that arrived as a photo
async function transcribeImage(image) {
    return transcribe(image, {
        source: 'Image',

        instruction: IMAGE_INSTRUCTION,

        prompt:
            'Transcribe this page. Reply with the text and the descriptions only.',

        failureMessage:
            'The AI assistant could not read that image'
    });
}

//Read a stored document: how a lesson whose text was never read is picked
//up again, because the original photo is not kept and a PDF wrapped around
//one holds no text layer to parse. Gemini accepts a PDF directly, so the
//bytes from storage can be sent as they are.
async function transcribeDocument(document) {
    return transcribe(document, {
        source: 'Document',

        instruction:
            'You transcribe study material from documents for students. ' +
            'Reproduce every readable word exactly as it appears, keeping the reading order. ' +
            'Describe any diagram, graph, table or figure in words, and label each description clearly. ' +
            'Add nothing else: no advice, no summary of your own, no commentary.',

        prompt:
            'Transcribe this document. Reply with the text and the descriptions only.',

        failureMessage:
            'The AI assistant could not read that document'
    });
}

//quiz -> [{ question, options: [4], correctAnswer }]
//
//`askedQuestions` is the negative history, the same list the flashcards
//generator receives.
async function generateQuiz(
    text,
    { askedQuestions = [] } = {}
) {
    const raw = await callGemini({
        systemInstruction:
            'You write multiple-choice quizzes from study notes.',

        prompt:
            askedQuestionsBlock(askedQuestions) +
            'Create 5 multiple-choice questions from the notes below. ' +
            'Return ONLY a JSON array where each item is ' +
            '{"question": "...", "options": ["A", "B", "C", "D"], ' +
            '"correctAnswer": "..."}. Every item must have exactly four ' +
            'options and "correctAnswer" must repeat one of them.\n\n' +
            `Notes:\n${clipContext(text)}`,

        temperature: 0.4,
        maxOutputTokens: 1800,
        json: true
    });

    const questions = parseJsonArray(raw)
        .map((item) => ({
            question: String(item.question ?? '').trim(),

            options: Array.isArray(item.options)
                ? item.options.map((option) =>
                    String(option).trim()
                )
                : [],

            correctAnswer: String(
                item.correctAnswer ?? ''
            ).trim()
        }))
        .filter(
            (item) =>
                item.question &&
                item.options.length === 4 &&
                item.correctAnswer
        );

    if (questions.length === 0) {
        throw new Error(
            'The AI did not return any usable quiz questions'
        );
    }

    return questions;
}

//After a quiz has been marked, explain each answer against the material
//it was built from: why the correct option is right, and why each of the
//others is wrong. One call for the whole quiz, because a question's own
//call would cost more sentences than the quiz did.
//
//The result is one string per question, in the same order. A question the
//model skipped comes back as an empty string, so the caller can store the
//array without shifting the explanations onto the wrong questions.
async function explainQuizAnswers({
    sourceText = '',
    questions = []
}) {
    const list = Array.isArray(questions) ? questions : [];

    if (list.length === 0) {
        return [];
    }

    const numbered = list
        .map((question, index) => {
            const options = Array.isArray(question.options)
                ? question.options
                : [];

            return (
                `${index + 1}. ${String(
                    question.question ?? ''
                ).trim()}\n` +
                options
                    .map((option) => `   - ${option}`)
                    .join('\n') +
                `\n   Correct answer: ${String(
                    question.correctAnswer ?? ''
                ).trim()}`
            );
        })
        .join('\n\n');

    const hasContext =
        typeof sourceText === 'string' &&
        sourceText.trim().length > 0;

    const raw = await callGemini({
        systemInstruction:
            'You explain marked quiz answers to a student. You are clear, ' +
            'encouraging and concrete, and you answer with strict JSON and ' +
            'nothing else.',

        prompt:
            (hasContext
                ? `The material the quiz was built from:\n${clipContext(
                    sourceText
                )}\n\n`
                : 'The material the quiz was built from is no longer ' +
                  'available, so explain from general knowledge.\n\n') +
            `The marked questions:\n${numbered}\n\n` +
            'For each question write one explanation of two to three ' +
            'sentences: why the correct answer is right, and why each of ' +
            'the other options is wrong. Use the material where it covers ' +
            'the point; if it does not, say so in a few words and then ' +
            'explain correctly from general knowledge. Address the student ' +
            'directly, name the options in words rather than by letter ' +
            'alone, and keep each explanation under 90 words.\n\n' +
            'Return ONLY a JSON array of objects, one per question, in the ' +
            'same order: [{"explanation":"..."}]',

        //explaining is writing, not inventing: a little variation is fine,
        //a different answer is not
        temperature: 0.3,
        maxOutputTokens: 2400,
        json: true
    });

    const parsed = parseJsonArray(raw);

    return list.map((_, index) =>
        String(parsed[index]?.explanation ?? '')
            .replace(/\s+/g, ' ')
            .trim()
    );
}

const MEETING_INSTRUCTION =
    'You read classroom chat messages and decide whether a message announces '
    + 'an online class or meeting (a Google Meet, Zoom or Teams lesson for '
    + 'students). You answer with strict JSON and nothing else.';

//read one chat message and return its online-meeting announcement, or
//null when the message is ordinary chat and not a meeting notice.
//
//The caller passes the sender's name and role because a student saying
//"let's start a meet" is not a class announcement: a student sender who
//still names a real meeting with a real url is surfaced, but the card
//keeps the sender's own name as the host. It is the caller's job to
//tolerate failure -- a chat POST must never fail because the extraction
//did -- so errors are thrown and caught there.
async function extractMeetingNotification({
    message,
    senderName,
    senderRole,

    //the class the chat is bound to, used for the "Class 12A3" label and
    //for dating "tomorrow" in context
    classLabel,

    //when the message was posted, so "tomorrow at 9" is resolved against
    //that day and not against the later moment the extraction runs
    currentDate = new Date().toISOString()
}) {
    const raw = await callGemini({
        systemInstruction: MEETING_INSTRUCTION,

        prompt:
            `Message posted at: ${currentDate}\n`
            + `Current server date: ${new Date().toISOString()}\n\n`
            + `Chat room: Class ${classLabel}\n`
            + `Sender: ${senderName} (role: ${senderRole})\n\n`
            + `Chat message:\n"""\n${String(message ?? '').slice(0, 1000)}\n"""\n\n`
            + 'Decide whether this message announces an online class or '
            + 'meeting. Return ONLY a JSON object with exactly these keys:\n'
            + '- isOnlineMeeting (boolean): true only when a class meeting, '
            + 'not a general reminder, is announced\n'
            + '- dateLabel (string): a short human-readable date/time for a '
            + 'card badge, e.g. "Tomorrow, 9:00 AM", relative to the message '
            + 'posted date above (not to the current server date)\n'
            + '- meetingDateIso (string or null): the date resolved against '
            + 'the MESSAGE POSTED date as an ISO 8601 string, or null if no '
            + 'time was given\n'
            + '- teacherName (string): the host, or the sender\'s name if '
            + 'none is named\n'
            + '- title (string): a rephrased meeting title of 3 to 7 words\n'
            + '- description (string): one or two sentences on what the '
            + 'online class is about\n'
            + '- meetingUrl (string): the meeting link in the message, or '
            + 'an empty string when there is none',

        //extraction is a reading task: no room for creative drift
        temperature: 0.2,

        maxOutputTokens: 600,

        json: true
    });

    const result = parseJsonObject(raw);

    if (result.isOnlineMeeting !== true) {
        return null;
    }

    const meetingDate = result.meetingDateIso
        ? new Date(result.meetingDateIso)
        : null;

    return {
        dateLabel: String(result.dateLabel ?? '').trim(),

        //a valid ISO string must read back as a date and not be in 1970
        //through a nonsense zero
        meetingDate:
            meetingDate && !Number.isNaN(meetingDate.getTime())
                ? meetingDate
                : null,

        teacherName: String(result.teacherName ?? senderName)
            .trim()
            || String(senderName),

        title: String(result.title ?? '').trim(),

        description: String(result.description ?? '').trim(),

        message: String(result.message ?? message ?? '').trim(),

        meetingUrl: String(result.meetingUrl ?? '').trim()
    };
}

//Recognise the teaching sections and the printed questions in a few pages
//of a lesson. The page markers in `pagesText` are authoritative, so the
//reader can later put a click target on the right page. Bounding boxes are
//deliberately not requested: the client finds the text in the PDF's own
//text layer instead of trusting invented coordinates.
async function extractLessonSections(pagesText) {
    const raw = await callGemini({
        systemInstruction:
            'You index school lesson documents for a study app. ' +
            'You only describe content that is actually present in the pages, ' +
            'and you answer with strict JSON and nothing else.',

        prompt:
            'Below are pages from one lesson. The [[Page N]] markers are the ' +
            'real page numbers and must be used exactly as written.\n\n' +
            'Find two kinds of item:\n' +
            '- "section": a titled teaching section, heading or topic, with the ' +
            'text that belongs to it.\n' +
            '- "question": an exercise or question printed in the lesson that a ' +
            'student is asked to answer. Include the question number in the ' +
            'title when there is one, and include all options or sub-parts in ' +
            'the text. For a multiple-choice question, also put each printed ' +
            'choice in "options" as {"label":"A","text":"..."}; the text ' +
            'must exclude the printed letter. Use an empty options list when ' +
            'the question has no printed choices. Do not include worked ' +
            'answers.\n\n' +
            'Keep items in reading order. Use the exact wording for questions ' +
            'where possible. Do not invent, merge or paraphrase section titles. ' +
            'Keep each text under 1200 characters, and return at most 40 items. ' +
            'If a page contains no recognisable sections or questions, skip it.\n\n' +
            'Return ONLY a JSON object shaped like this:\n' +
            '{"sections":[{"kind":"section","title":"Photosynthesis",' +
            '"page":3,"text":"...","options":[]},{"kind":"question",' +
            '"title":"Question 4","page":4,"text":"Which gas ...?",' +
            '"options":[{"label":"A","text":"Oxygen"},' +
            '{"label":"B","text":"Carbon dioxide"}]}]}\n\n' +
            `Pages:\n${pagesText}`,

        //reading and indexing, not writing
        temperature: 0.1,
        maxOutputTokens: 5000,
        timeoutMs: 45000,
        json: true
    });

    const parsed = parseJsonObject(raw);

    return Array.isArray(parsed.sections)
        ? parsed.sections
        : [];
}

//A question about one recognised item, answered from that item and the
//rest of the lesson, with general knowledge as the fallback when the
//lesson does not cover it -- the same contract as askQuestion.
async function askSectionQuestion({
    section,
    lessonContext,
    question
}) {
    const options = Array.isArray(section.options)
        ? section.options
            .map((option) => {
                const label = String(option?.label ?? '').trim();
                const text = String(option?.text ?? '').trim();

                return text
                    ? `${label ? `${label}. ` : ''}${text}`
                    : '';
            })
            .filter(Boolean)
        : [];

    const clicked =
        `${section.kind === 'question' ? 'Question' : 'Section'}: ` +
        `${section.title}\n${section.text}` +
        (options.length > 0
            ? `\n\nPrinted choices:\n${options
                .map((option) => `- ${option}`)
                .join('\n')}`
            : '');

    return callGemini({
        systemInstruction:
            'You are a patient study assistant helping a student with one ' +
            'question from their lesson. Answer the student\'s question using ' +
            'the clicked item and the lesson context. If the lesson does not ' +
            'cover it, say so briefly, then answer from general knowledge. ' +
            'Stay focused on what was asked and explain step by step when that ' +
            'helps.',

        prompt:
            `The item the student clicked:\n${clicked}\n\n` +
            `The rest of the lesson (for context):\n${clipContext(
                lessonContext
            )}\n\n` +
            `Student question:\n${question}`,

        temperature: 0.4,
        maxOutputTokens: 900
    });
}

//The bell gives every card one short line. A chat announcement already
//arrives from extractMeetingNotification with an AI-written title and
//description; a posted event or course is summarised here, so all three
//types read at the same length.
const NOTICE_SUMMARY_INSTRUCTION =
    'You write very short summaries of school notices for a student\'s ' +
    'notification feed. You answer with one plain sentence and nothing else.';

async function summarizeNotice({ kind, title, body }) {
    const raw = await callGemini({
        systemInstruction: NOTICE_SUMMARY_INSTRUCTION,

        prompt:
            `Notice type: ${String(kind ?? 'notice').trim()}\n` +
            `Title: ${String(title ?? '').trim()}\n` +
            `Details:\n"""\n${String(body ?? '').slice(0, 1500)}\n"""\n\n` +
            'Write one sentence of at most 22 words telling a student ' +
            'what this is and the one detail that matters (when, where or ' +
            'what to do). No preamble, no quotation marks, no heading.',

        temperature: 0.3,
        maxOutputTokens: 120
    });

    const summary = String(raw ?? '')
        .replace(/\s+/g, ' ')
        .replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, '')
        .trim();

    return summary.length > 200
        ? `${summary.slice(0, 197).trim()}...`
        : summary;
}

//Read a photographed test paper: its questions, the points each one is
//worth and the marks written on it. The controller does the arithmetic
//(see features/users/paperGrade.js), so this helper only reports what the
//page actually shows -- a total it invents here would be indistinguishable
//from one that was printed.
const PAPER_GRADE_INSTRUCTION =
    'You read photographed school test papers and report their marking. ' +
    'You transcribe only what is visible: question numbers, the points ' +
    'printed for a question, the teacher\'s marks and any written feedback. ' +
    'You answer with strict JSON and nothing else.';

async function gradeTestPaper({
    image,
    subject,
    term,
    studentName
}) {
    const termLabel =
        term === 'term2' ? 'Term 2' : 'Term 1';

    try {
        const raw = await callGemini({
            systemInstruction:
                PAPER_GRADE_INSTRUCTION,

            prompt:
                `Subject: ${String(subject ?? '').trim()}\n` +
                `Student: ${String(studentName ?? '').trim()}\n` +
                `Term: ${termLabel}\n\n` +
                'This is a photographed test paper. Read every question ' +
                'and the student\'s answer. Then:\n' +
                '- If the paper prints a maximum score for a question ' +
                '(for example "(2 marks)" or "2đ"), put that number in ' +
                '"points". If it prints none, use null.\n' +
                '- If the paper prints an overall total (for example "Total: ' +
                '10" or "/10"), put that number in "totalPossible". If it ' +
                'prints none, use null.\n' +
                '- If a teacher\'s mark or tick is visible on a question, ' +
                'use it as "awarded" and do not re-grade that answer. If no ' +
                'mark is visible, grade the answer yourself from what is ' +
                'written, and say briefly why in "feedback".\n' +
                '- Never invent questions, points or marks that the photo ' +
                'does not show. A blurred or unreadable answer earns 0 and ' +
                'says so in "feedback".\n\n' +
                'Return ONLY a JSON object shaped like this:\n' +
                '{"questions":[{"number":"1","prompt":"short text of ' +
                'the question","points":2,"awarded":1.5,"feedback":"one ' +
                'sentence"}],"totalPossible":10,"score":75,' +
                '"confidence":"high","summary":"one or two sentences for ' +
                'the teacher"}\n\n' +
                'Use null for "points", "awarded" or "totalPossible" ' +
                'when the paper does not show them. "score" is the overall ' +
                'percentage out of 100. "confidence" is "high", "medium" ' +
                'or "low", depending on how legible the page is. Keep the ' +
                'list in the paper\'s reading order.',

            image,

            //reading a marked page is transcribing, not writing
            temperature: 0.1,
            maxOutputTokens: 5000,
            timeoutMs: VISION_TIMEOUT_MS,
            json: true
        });

        return parseJsonObject(raw);
    } catch (error) {
        console.error(
            'Test paper grading failed:',
            error
        );

        const failure = new Error(
            error.status === 500
                ? error.message
                : 'The AI could not read that paper. Try a clearer photo.'
        );

        failure.status = error.status || 502;

        throw failure;
    }
}

//Read a marked paper for the study assistant: which questions the student
//got wrong, what they wrote, and what the right answer is.
//
//This is narrower than gradeTestPaper above: that one marks a paper the
//teacher has not marked yet, while this one reads a page the teacher has
//already returned, so the wrong answers are the teacher's verdict rather
//than a second opinion.
const PAPER_MISTAKE_INSTRUCTION =
    'You read photographed school test papers that a teacher has already ' +
    'marked. You report only the questions the student answered wrongly, ' +
    'transcribing what is visible: the question, the answer written and ' +
    'the correction beside it. You never invent a question, an answer or ' +
    'a correction. You answer with strict JSON and nothing else.';

async function findPaperMistakes({
    image,
    subject,
    term,
    studentName
}) {
    const termLabel =
        term === 'term2' ? 'Term 2' : 'Term 1';

    try {
        const raw = await callGemini({
            systemInstruction:
                PAPER_MISTAKE_INSTRUCTION,

            prompt:
                `Subject: ${String(subject ?? '').trim()}\n` +
                `Student: ${String(studentName ?? '').trim()}\n` +
                `Term: ${termLabel}\n\n` +
                'This is a photographed test paper the teacher has marked. ' +
                'Read every question and the marks written on it: ticks, ' +
                'crosses, minus signs, the word "sai", points deducted and ' +
                'any correction written in the margin or over the answer. ' +
                'Then report the questions the student got wrong:\n' +
                '- A question counts as wrong only when the page shows it: a ' +
                'cross, a deduction, a correction or a blank answer where one ' +
                'was expected. A question with no visible mark is not wrong ' +
                'and is left out.\n' +
                '- "question" is a short text of what the question asks.\n' +
                '- "yourAnswer" is what the student actually wrote. Use ' +
                '"left blank" when nothing was written.\n' +
                '- "correctAnswer" is the right answer. When the teacher ' +
                'wrote it on the page, transcribe theirs; only when the page ' +
                'shows none, work it out yourself.\n' +
                '- "note" is one short sentence naming the mistake (a sign ' +
                'error, a wrong formula, a missing step, a misread question).\n' +
                '- "topics" is 2 to 5 short study topics naming the knowledge ' +
                'each mistake needs, written in the language of the paper, so ' +
                'a video search can look for those lessons.\n' +
                '- When nothing is marked wrong, return an empty list and say ' +
                'so in "summary".\n\n' +
                'Return ONLY a JSON object shaped like this:\n' +
                '{"mistakes":[{"number":"3","question":"short text of the ' +
                'question","yourAnswer":"what the student wrote",' +
                '"correctAnswer":"the right answer","note":"one sentence"}],' +
                '"topics":["short topic","another topic"],' +
                '"summary":"one or two sentences",' +
                '"confidence":"high"}\n\n' +
                'Keep the list in the paper\'s reading order. "confidence" is ' +
                '"high", "medium" or "low", depending on how legible the ' +
                'page is.',

            image,

            //reading a marked page is transcribing, not writing
            temperature: 0.1,
            maxOutputTokens: 2000,
            timeoutMs: VISION_TIMEOUT_MS,
            json: true
        });

        return parseJsonObject(raw);
    } catch (error) {
        console.error(
            'Marked paper reading failed:',
            error
        );

        const failure = new Error(
            error.status === 500
                ? error.message
                : 'The AI could not read that marked paper.'
        );

        failure.status = error.status || 502;

        throw failure;
    }
}

module.exports = {
    EMPTY_REPLY_MESSAGE,
    callGemini,
    summarizeNotice,
    transcribeImage,
    transcribeDocument,
    generateSummary,
    askQuestion,
    askSectionQuestion,
    extractLessonSections,
    generateFlashcards,
    generateQuiz,
    explainQuizAnswers,
    gradeTestPaper,
    findPaperMistakes,
    extractMeetingNotification
};
