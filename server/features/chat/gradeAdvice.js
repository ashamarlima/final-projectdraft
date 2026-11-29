//Reading a student's grades for the AI assistant.
//
//Grades live on the account as a list of { subject, term1, term2 }, one per
//subject the school created (see userModels.js). The mark is per term, so
//the subject's score below is the mean of the terms that have one. Nothing
//here names a subject: the assistant advises on whatever the student is
//actually graded on, so adding a subject to the catalogue is enough for it
//to appear in the advice.

//The term marks a subject actually holds. A term that has not been marked
//is left out, so it never counts as a zero.
function termScores(entry) {
    return [entry?.term1, entry?.term2]
        .filter(
            (value) =>
                value !== null &&
                value !== undefined &&
                String(value).trim() !== ''
        )
        .map(Number)
        .filter((value) => Number.isFinite(value));
}

//A subject's score: the mean of its marked terms, or null when neither is
//marked.
function subjectScore(entry) {
    const scores = termScores(entry);

    if (scores.length === 0) {
        return null;
    }

    return (
        scores.reduce(
            (total, score) => total + score,
            0
        ) / scores.length
    );
}

//The graded subjects, each as { subject, score }. A subject with no marked
//term is left out, so "not graded" never reads as a zero.
function gradedSubjects(grades = []) {
    return (Array.isArray(grades) ? grades : [])
        .map((entry) => ({
            subject: String(entry?.subject),
            score: subjectScore(entry)
        }))
        .filter((entry) => entry.score !== null);
}

//The `count` lowest-scoring subjects, which is where the assistant suggests
//starting. Ties keep their stored order, so the advice is stable between
//requests.
function weakestSubjects(grades = [], count = 2) {
    return [...gradedSubjects(grades)]
        .sort(
            (first, second) =>
                first.score - second.score
        )
        .slice(0, count);
}

//The search query behind a recommended video for one subject.
//
//The term descriptions of the subject (and of any teacher course with the
//same name) name the actual topics, so the search is about what the class
//is studying this term rather than the subject title alone. The query asks
//for Vietnamese-language lessons, which is the language the class is
//taught in, and carries the student's mark when one is known so the
//results lean toward the level they are working at.
function videoSearchQuery(
    subject,
    classSearchText,
    options = {}
) {
    const topic = String(options.topic || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);

    const mark = Number.isFinite(options.score)
        ? `điểm ${Math.round(options.score)}`
        : '';

    return [
        subject,
        topic,
        'bài giảng tiếng Việt',
        classSearchText,
        mark
    ]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
}

module.exports = {
    termScores,
    subjectScore,
    gradedSubjects,
    weakestSubjects,
    videoSearchQuery
};
