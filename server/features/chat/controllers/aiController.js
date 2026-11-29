const User = require("../../users/models/userModels");

const Subject = require("../../subjects/models/Subject");

const {
    callGemini,
    EMPTY_REPLY_MESSAGE
} = require("../../../shared/ai");

const {
    thumbnailFor
} = require("../videoThumbnail");

const {
    gradedSubjects,
    weakestSubjects,
    videoSearchQuery
} = require("../gradeAdvice");

const {
    reviewMarkedPapers,
    mistakeBlockForPrompt,
    mistakeTopicFor,
    mistakeSummaryMarkdown
} = require("../paperReview");

const MAX_VIDEOS_PER_SUBJECT = 2;

//search YouTube for real, embeddable videos about the topic
async function fetchYouTubeVideos(searchQuery) {
    const searchUrl =
        "https://www.googleapis.com/youtube/v3/search?part=snippet" +
        "&type=video&videoEmbeddable=true" +
        `&maxResults=${MAX_VIDEOS_PER_SUBJECT}` +
        `&q=${encodeURIComponent(searchQuery)}` +
        `&key=${encodeURIComponent(process.env.YOUTUBE_API_KEY)}`;

    const response = await fetch(searchUrl, {
        signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
        throw new Error(
            `YouTube API request failed with status ${response.status}`
        );
    }

    const data = await response.json();

    return (data.items || [])
        .map((item) => ({
            videoId:
                item.id?.videoId,

            title:
                item.snippet?.title,

            channelTitle:
                item.snippet?.channelTitle,

            //The response's own thumbnail when it has one; otherwise the
            //still built from the video id, so every suggestion carries a
            //real picture even when YouTube omits `thumbnails`.
            thumbnail: thumbnailFor(
                item.snippet?.thumbnails,
                item.id?.videoId
            )
        }))
        .filter((video) =>
            Boolean(video.videoId)
        );
}

//fallback recommendations that link to a YouTube search results
//page (used when no YouTube API key is set or the API is down)
function buildSearchFallback(
    weakSubjects,
    classSearchText,
    termTopics = {}
) {
    return weakSubjects.map(({ subject, score }) => {
        const videoId =
            `search-${subject.toLowerCase()}-${classSearchText
                .toLowerCase()
                .replace(/\s+/g, "-")}`;

        return {
            source: "search",
            subject,
            score,

            videoId,

            title: videoSearchQuery(
                subject,
                classSearchText,
                {
                    topic: termTopics[subject],
                    score
                }
            ),

            url:
                `https://www.youtube.com/results?search_query=${encodeURIComponent(
                    videoSearchQuery(
                        subject,
                        classSearchText,
                        {
                            topic: termTopics[subject],
                            score
                        }
                    )
                )}`
        };
    });
}

//student AI chat

exports.studentChat = async (req, res) => {
    try {
        if (!process.env.GEMINI_API_KEY) {
            return res.status(500).json({
                message:
                    "GEMINI_API_KEY is missing from the .env file"
            });
        }

        const userId =
            req.user?._id ||
            req.user?.id;

        if (!userId) {
            return res.status(401).json({
                message:
                    "User authentication failed"
            });
        }

        const student = await User.findById(
            userId
        ).select(
            "name classroom role grades"
        );

        if (!student) {
            return res.status(404).json({
                message:
                    "Student not found"
            });
        }

        if (student.role !== "student") {
            return res.status(403).json({
                message:
                    "This AI assistant is only available to students"
            });
        }

        const message =
            req.body.message?.trim() ||
            "Analyze my grades and give me study advice.";

        if (message.length > 1000) {
            return res.status(400).json({
                message:
                    "Your message must be less than 1000 characters"
            });
        }

        //The subjects are the ones the school created, so this reads
        //whatever the student is actually graded on rather than a fixed
        //list. A subject with no mark is left out.
        const grades = gradedSubjects(student.grades);

        //the two lowest subjects, where the assistant suggests starting
        const weakSubjects = weakestSubjects(
            student.grades,
            2
        );

        const classroom =
            String(student.classroom || "").trim();

        const classSearchText =
            classroom
                ? `class ${classroom}`
                : "students";

        //The term descriptions name the topics the class is actually
        //studying, so a video search can look for those instead of just
        //the subject title. Both the school catalogue and any teacher
        //course with the same name contribute; the student's room is
        //read from the same grade entries the advice uses.
        let termTopics = {};

        try {
            const subjectNames = (student.grades || [])
                .map((entry) => String(entry.subject))
                .filter(Boolean);

            const subjectDocs = subjectNames.length
                ? await Subject.find({
                    name: { $in: subjectNames }
                })
                    .select("name term1 term2")
                    .lean()
                : [];

            termTopics = subjectDocs.reduce((topics, doc) => {
                const text = [
                    doc.term1?.description,
                    doc.term2?.description
                ]
                    .filter(Boolean)
                    .join(" ")
                    .replace(/\s+/g, " ")
                    .trim();

                if (!text) {
                    return topics;
                }

                topics[doc.name] = topics[doc.name]
                    ? `${topics[doc.name]} ${text}`.slice(0, 240)
                    : text.slice(0, 240);

                return topics;
            }, {});

        } catch (error) {
            //a topic lookup that fails only widens the search query
            console.error(
                "Subject term lookup failed:",
                error
            );
        }

        //The pages behind the marks: which questions the student got wrong
        //on the paper the teacher attached. A page is read once and the
        //reading stored on it, so a long chat pays for a photograph once
        //rather than on every message.
        const paperReviews =
            await reviewMarkedPapers({
                studentId: student._id,
                studentName: student.name,
                weakSubjects: weakSubjects.map(
                    (entry) => entry.subject
                )
            });

        //A video is picked for what the student actually got wrong: a
        //subject with a wrong question is searched for that question. Only
        //when no paper yields a mistake does the search fall back to the
        //weakest subjects and their term outlines.
        const mistakeSubjects = [
            ...new Set(
                paperReviews
                    .filter(
                        (review) =>
                            (review.mistakes || []).length > 0
                    )
                    .map(
                        (review) => review.subject
                    )
            )
        ];

        const videoTargets = mistakeSubjects
            .map((subject) =>
                grades.find(
                    (entry) =>
                        entry.subject === subject
                )
            )
            .filter(Boolean);

        if (videoTargets.length === 0) {
            videoTargets.push(...weakSubjects);
        }

        const targets = videoTargets.slice(0, 2);

        //what each target is searched for: the wrong questions when there
        //are any, otherwise the term outline
        const videoTopics = targets.reduce(
            (topics, { subject }) => {
                topics[subject] =
                    mistakeTopicFor(
                        paperReviews,
                        subject
                    ) || termTopics[subject];

                return topics;
            },
            {}
        );

        //recommend real, playable videos from the YouTube API when
        //a key is configured; otherwise fall back to search links

        let videoRecommendations =
            buildSearchFallback(
                targets,
                classSearchText,
                videoTopics
            );

        if (process.env.YOUTUBE_API_KEY) {
            try {
                const groupedResults =
                    await Promise.all(
                        targets.map(
                            async ({
                                subject,
                                score
                            }) => {
                                try {
                                    const videos =
                                        await fetchYouTubeVideos(
                                            videoSearchQuery(
                                                subject,
                                                classSearchText,
                                                {
                                                    topic: termTopics[subject],
                                                    score
                                                }
                                            )
                                        );

                                    return videos
                                        .slice(
                                            0,
                                            MAX_VIDEOS_PER_SUBJECT
                                        )
                                        .map((video) => ({
                                            source:
                                                "youtube",

                                            subject,
                                            score,

                                            videoId:
                                                video.videoId,

                                            title:
                                                video.title ||
                                                videoSearchQuery(
                                                    subject,
                                                    classSearchText,
                                                    {
                                                        topic:
                                                            videoTopics[
                                                                subject
                                                            ],
                                                        score
                                                    }
                                                ),

                                            channelTitle:
                                                video.channelTitle ||
                                                "",

                                            thumbnail:
                                                video.thumbnail,

                                            url:
                                                `https://www.youtube.com/watch?v=${video.videoId}`
                                        }));

                                } catch (error) {
                                    console.error(
                                        `YouTube search failed for ${subject}:`,
                                        error
                                    );

                                    return [];
                                }
                            }
                        )
                    );

                const realVideos =
                    groupedResults.flat();

                //only keep the fallback when no real video was found
                if (realVideos.length > 0) {
                    videoRecommendations =
                        realVideos;
                }

            } catch (error) {
                console.error(
                    "YouTube API error:",
                    error
                );
            }
        }

        const firstName =
            student.name
                ?.trim()
                .split(" ")[0] ||
            "Student";

        const systemInstruction = `
You are a supportive academic study assistant.

Rules:
- Use only the student information provided.
- Never invent or change grades.
- Clearly explain when a subject has not been graded.
- Explain the student's strongest and weakest subjects.
- Give practical and encouraging study advice.
- Name the student's actual term marks when pointing at a subject.
- Do not insult or shame the student.
- Keep the response below 350 words.
- Address the student using their first name.
- The app has already listed the questions marked wrong on the attached papers above your reply. Do not list them again; explain what each wrong answer shows the student misunderstood.
- When a wrong answer is listed, say which idea it tests and how to practise it, naming that idea in words a video search could use.
- When no marked paper has been read, say so plainly and never guess what was on one.
        `;

        //One line per subject the account holds, showing both term marks,
        //so the model sees what the student is actually graded on without
        //this file naming any subject itself. A term that has not been
        //marked reads as "Not graded" rather than as a zero, and the list
        //is whatever the account was graded on, so the advice never claims
        //a subject does not exist.
        const markText = (value) =>
            value === null ||
                value === undefined ||
                String(value).trim() === ""
                ? "Not graded"
                : String(value);

        const gradeLines = student.grades?.length
            ? student.grades
                .map(
                    (entry) =>
                        `${entry.subject}: Term 1 = ${markText(
                            entry.term1
                        )}, Term 2 = ${markText(entry.term2)}`
                )
                .join("\n")
            : "No subjects have grades recorded yet.";

        const prompt = `
Student information:

First name: ${firstName}
Classroom: ${student.classroom}

Grades:
${gradeLines}

Marked papers (read from the photos the teacher attached):
${mistakeBlockForPrompt(paperReviews)}

Student question:
${message}
        `;

        //The model choice, the API key, the request/response shape and
        //the request timeout all live in shared/ai.js, the same helper
        //the notes and lesson assistants use, so there is only one
        //place that talks to Gemini.
        const reply = await callGemini({
            systemInstruction,
            prompt,
            temperature: 0.4,
            maxOutputTokens: 700
        });

        //The wrong questions are listed from the stored reading rather than
        //from the model's prose: a question number, the answer that was
        //written and the correction are transcribed facts, and a model can
        //quietly rephrase one. The AI text then follows with the advice.
        const mistakesMarkdown =
            mistakeSummaryMarkdown(paperReviews);

        return res.status(200).json({
            message:
                "AI response generated",

            student: {
                name:
                    student.name,

                classroom:
                    student.classroom,

                grades
            },

            reply: mistakesMarkdown
                ? `${mistakesMarkdown}\n\n${reply}`
                : reply,

            videoRecommendations
        });

    } catch (error) {
        console.error(
            "Student AI error:",
            error
        );

        //Gemini's own status is passed through when the provider
        //turned the request down (a 429 quota error, say), so the
        //client can tell that apart from a failure on our side. An
        //empty reply is reported by name because it needs no
        //explanation; anything else gets the generic message, since
        //the raw one names our internals.
        const upstreamStatus =
            error.upstreamStatus;

        return res
            .status(upstreamStatus || 500)
            .json({
                message:
                    !upstreamStatus &&
                        error.message ===
                        EMPTY_REPLY_MESSAGE
                        ? error.message
                        : "Failed to generate AI advice",

                error: error.message
            });
    }
};
