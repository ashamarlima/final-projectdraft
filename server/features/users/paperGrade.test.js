//The arithmetic behind an AI-read paper: the model reports what it saw,
//but the total and the percentage are calculated here.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    normalizePaperGrade
} = require('./paperGrade');

test('sums the points printed on each question', () => {
    const result = normalizePaperGrade({
        questions: [
            { number: '1', points: 5, awarded: 4 },
            { number: '2', points: 5, awarded: 2 }
        ]
    });

    assert.equal(result.method, 'printed-points');
    assert.equal(result.totalPoints, 10);
    assert.equal(result.earnedPoints, 6);
    assert.equal(result.score, 60);
    assert.equal(result.questions[0].points, 5);
});

test('shares a printed overall total between the questions', () => {
    const result = normalizePaperGrade({
        totalPossible: 20,
        questions: [
            { awarded: 5 },
            { awarded: 2.5 },
            { awarded: 5 },
            { awarded: 0 }
        ]
    });

    assert.equal(result.method, 'printed-total');
    assert.equal(result.totalPoints, 20);
    assert.equal(result.questions[0].points, 5);
    assert.equal(result.earnedPoints, 12.5);
    assert.equal(result.score, 62.5);
});

test('falls back to one point per question when nothing is printed', () => {
    const result = normalizePaperGrade({
        questions: [
            { awarded: 1 },
            { awarded: 1 },
            { awarded: 0 }
        ]
    });

    assert.equal(result.method, 'equal-split');
    assert.equal(result.totalPoints, 3);
    assert.equal(result.questions[2].points, 1);
    assert.equal(result.score, 66.67);
});

test('clamps an award to what the question is worth', () => {
    const result = normalizePaperGrade({
        questions: [{ points: 2, awarded: 9 }]
    });

    assert.equal(result.questions[0].awarded, 2);
    assert.equal(result.earnedPoints, 2);
    assert.equal(result.score, 100);
});

test('keeps an overall mark when no question awards were read', () => {
    const result = normalizePaperGrade({
        totalPossible: 10,
        score: 70,
        questions: [{}, {}]
    });

    assert.equal(result.earnedPoints, 7);
    assert.equal(result.score, 70);
});

test('reports no score rather than zero when nothing was awarded', () => {
    const result = normalizePaperGrade({
        questions: [{}]
    });

    assert.equal(result.score, null);
    assert.equal(result.earnedPoints, 0);
});

test('refuses a reply with no questions', () => {
    assert.throws(
        () => normalizePaperGrade({ questions: [] }),
        (error) => error.status === 422
    );
});
