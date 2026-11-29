//XP and levelling rules.
//
//XP is stored on the user document and only ever goes up. The level is
//derived from it (see the virtual on models/userModels.js), so the two
//can never drift apart.
//
//This module is deliberately dependency-free: models/userModels.js
//requires it, so requiring a model from here would create a cycle.

//XP needed to move up one level
const XP_PER_LEVEL = 100;

//watch time -> XP
const XP_PER_WATCHED_MINUTE = 10;

//a correctly answered quiz question -> XP
const XP_PER_CORRECT_ANSWER = 10;

const levelForXp = (xp) =>
    Math.floor(Math.max(0, Number(xp) || 0) / XP_PER_LEVEL) + 1;

//Grades contribute their own value as XP (0-100 per term), which makes
//grade XP idempotent: re-saving the same grades gains nothing and only an
//improvement is awarded.
//
//The subjects are the ones the school created in the catalogue, so this
//takes the student's stored grade list rather than a fixed set of names:
//adding a subject gains it XP without this file changing. Each entry holds
//both term marks, and a term that has not been marked (null) contributes
//nothing.
const gradeXp = (grades = []) => {
    const list = Array.isArray(grades) ? grades : [];

    //a mark outside 0-100 is clamped rather than trusted; a blank term
    //(null, undefined or "") is worth nothing
    const termXp = (value) => {
        if (
            value === null ||
            value === undefined ||
            String(value).trim() === ''
        ) {
            return 0;
        }

        const score = Number(value);

        if (!Number.isFinite(score)) {
            return 0;
        }

        return Math.min(Math.max(score, 0), 100);
    };

    return list.reduce(
        (total, entry) =>
            total +
            termXp(entry?.term1) +
            termXp(entry?.term2),
        0
    );
};

//XP for time actually spent watching a recommended video
const watchedXp = (seconds) =>
    Math.floor(Math.max(0, Number(seconds) || 0) / 60) *
    XP_PER_WATCHED_MINUTE;

//XP a quiz attempt is worth. `correct` is the number of questions the
//server itself graded as right, so the value can never come from the
//browser. Only the improvement over the student's best previous attempt
//on the same note is credited (see the quizzes controller), which makes
//retaking a quiz idempotent rather than farmable.
const quizXp = (correct) =>
    Math.max(0, Math.floor(Number(correct) || 0)) *
    XP_PER_CORRECT_ANSWER;

module.exports = {
    levelForXp,
    gradeXp,
    watchedXp,
    quizXp
};
