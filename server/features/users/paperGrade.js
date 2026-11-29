//Turning what the model read off a test paper into a mark.
//
//The model is asked for the questions, the points each one is worth and the
//points it awarded, but a photographed page is never perfectly clear, so
//the arithmetic is done here instead of trusting the reply's own total:
//
//  * when every question prints its own points, the paper's total is their
//    sum -- that is the paper's own marking scheme;
//  * when only an overall total is printed ("/10"), that total is shared
//    evenly between the questions;
//  * when neither is printed, every question is worth one point, so the
//    paper is marked out of its question count.
//
//A question's award can never exceed what the question is worth, and the
//returned `score` is always the percentage the grade page stores (0-100).

const MAX_QUESTIONS = 100;

//A number from the reply, or null. Strings are accepted because models
//sometimes quote numbers; an empty or negative value is not a mark.
function toNumber(value) {
    if (
        value === null ||
        value === undefined ||
        String(value).trim() === ''
    ) {
        return null;
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < 0) {
        return null;
    }

    return number;
}

const round2 = (value) =>
    Math.round(value * 100) / 100;

const cleanText = (value, limit) =>
    String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, limit);

//One normalised breakdown. `method` tells the teacher where the total came
//from, because "the paper shows 5 + 5" and "we split 10 four ways" are
//different claims about the same photograph.
function normalizePaperGrade(raw = {}) {
    const list = Array.isArray(raw.questions)
        ? raw.questions
        : [];

    const questions = list
        .slice(0, MAX_QUESTIONS)
        .map((question, index) => ({
            number:
                cleanText(question?.number, 20) ||
                String(index + 1),

            prompt: cleanText(
                question?.prompt ?? question?.question,
                300
            ),

            points: toNumber(
                question?.points ?? question?.maxPoints
            ),

            awarded: toNumber(
                question?.awarded ?? question?.score
            ),

            feedback: cleanText(
                question?.feedback ?? question?.comment,
                400
            )
        }));

    if (questions.length === 0) {
        const error = new Error(
            'The AI could not find any questions on that paper. Try a clearer photo.'
        );

        error.status = 422;

        throw error;
    }

    //the paper printed a points value for every question
    const everyQuestionHasPoints = questions.every(
        (question) =>
            question.points !== null &&
            question.points > 0
    );

    const printedTotal = toNumber(
        raw.totalPossible ?? raw.totalPoints
    );

    let method;
    let totalPoints;

    if (everyQuestionHasPoints) {
        method = 'printed-points';

        totalPoints = round2(
            questions.reduce(
                (total, question) =>
                    total + question.points,
                0
            )
        );
    } else if (printedTotal !== null && printedTotal > 0) {
        method = 'printed-total';
        totalPoints = printedTotal;
    } else {
        method = 'equal-split';
        totalPoints = questions.length;
    }

    //when the paper did not print per-question points, each question is
    //worth an equal share of the total
    const sharedPoints = round2(
        totalPoints / questions.length
    );

    let earnedPoints = 0;
    let anyAwarded = false;

    questions.forEach((question) => {
        if (!everyQuestionHasPoints) {
            question.points = sharedPoints;
        }

        if (question.awarded !== null) {
            anyAwarded = true;

            //a page cannot award more than a question is worth
            question.awarded = round2(
                Math.min(question.awarded, question.points)
            );

            earnedPoints += question.awarded;
        }
    });

    const reportedScore = toNumber(
        raw.score ?? raw.percentage
    );

    let score = null;

    if (anyAwarded) {
        earnedPoints = round2(earnedPoints);

        score = round2(
            (earnedPoints / totalPoints) * 100
        );
    } else if (reportedScore !== null) {
        //the model gave only an overall mark: keep that percentage and
        //show what it is worth out of the paper's total
        score = round2(
            Math.min(reportedScore, 100)
        );

        earnedPoints = round2(
            (score / 100) * totalPoints
        );
    }

    const confidence = [
        'high',
        'medium',
        'low'
    ].includes(raw.confidence)
        ? raw.confidence
        : 'medium';

    return {
        questions,
        totalQuestions: questions.length,
        totalPoints,
        earnedPoints,
        score,
        method,
        confidence,

        summary: cleanText(
            raw.summary ?? raw.overallFeedback,
            600
        )
    };
}

module.exports = {
    normalizePaperGrade
};
