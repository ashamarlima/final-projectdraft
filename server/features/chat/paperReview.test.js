//The reading of a marked paper, as the study assistant uses it: the wrong
//questions are listed from the stored transcription, and the same text is
//what a video is searched for.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    dataUriToInline,
    normalizeReview,
    mistakeBlockForPrompt,
    mistakeTopicFor,
    mistakeSummaryMarkdown
} = require('./paperReview');

test('unpacks a stored paper image into an inline vision request', () => {
    const inline = dataUriToInline(
        'data:image/jpeg;base64,abc123\nxyz'
    );

    assert.deepEqual(inline, {
        mimeType: 'image/jpeg',
        data: 'abc123xyz'
    });
});

test('ignores a paper image that is not a data-uri', () => {
    assert.equal(dataUriToInline('https://example.com/1.jpg'), null);
    assert.equal(dataUriToInline(''), null);
    assert.equal(dataUriToInline(null), null);
});

test('keeps only mistakes that carry something readable', () => {
    const review = normalizeReview({
        mistakes: [
            {
                number: '3',
                question: '  Solve  2x = 8 ',
                yourAnswer: 'x = 8',
                correctAnswer: 'x = 4',
                note: 'divided by the wrong side'
            },
            { number: '4' },
            { question: 'Find the area' }
        ],
        topics: ['linear equations', 'linear equations']
    });

    assert.equal(review.mistakes.length, 2);
    assert.equal(review.mistakes[0].question, 'Solve 2x = 8');
    assert.equal(review.mistakes[0].yourAnswer, 'x = 8');

    //the unnumbered mistake is numbered by its place in what is shown
    assert.equal(review.mistakes[1].question, 'Find the area');
    assert.equal(review.mistakes[1].number, '2');

    //the short topic first, then the questions themselves, without repeats
    assert.deepEqual(review.topics, [
        'linear equations',
        'Solve 2x = 8',
        'Find the area'
    ]);
});

test('a subject is searched for its wrong questions', () => {
    const reviews = [
        {
            subject: 'Maths',
            term: 'term1',
            mistakes: [
                {
                    number: '3',
                    question: 'Solve 2x = 8',
                    note: 'sign error'
                }
            ]
        },
        {
            subject: 'Physics',
            term: 'term2',
            mistakes: []
        }
    ];

    const topic = mistakeTopicFor(reviews, 'Maths');

    assert.match(topic, /sign error/);
    assert.match(topic, /Solve 2x = 8/);
    assert.equal(mistakeTopicFor(reviews, 'Physics'), '');
    assert.equal(mistakeTopicFor(reviews, 'Chemistry'), '');
    assert.ok(mistakeTopicFor(reviews, 'Maths').length <= 160);
});

test('a saved reading is searched for its short study topics', () => {
    const reviews = [
        {
            subject: 'Maths',
            term: 'term1',
            topics: ['quadratic formula', 'factorising'],
            mistakes: [
                {
                    number: '3',
                    question:
                        'Solve x^2 - 5x + 6 = 0 by any method',
                    note: 'used the wrong formula'
                }
            ]
        }
    ];

    assert.equal(
        mistakeTopicFor(reviews, 'Maths'),
        'quadratic formula factorising'
    );
});

test('the prompt names the wrong answer and the correction', () => {
    const block = mistakeBlockForPrompt([
        {
            subject: 'Maths',
            term: 'term1',
            mistakes: [
                {
                    number: '3',
                    question: 'Solve 2x = 8',
                    yourAnswer: 'x = 8',
                    correctAnswer: 'x = 4',
                    note: 'sign error'
                }
            ]
        }
    ]);

    assert.match(block, /Maths \(Term 1\)/);
    assert.match(block, /Q3: Solve 2x = 8/);
    assert.match(block, /the student wrote: x = 8/);
    assert.match(block, /correct answer: x = 4/);
});

test('the prompt says so when no paper has been read', () => {
    assert.match(
        mistakeBlockForPrompt([]),
        /No marked paper has been read yet/
    );

    assert.match(
        mistakeBlockForPrompt([
            {
                subject: 'Maths',
                term: 'term1',
                mistakes: []
            }
        ]),
        /No marked paper has been read yet/
    );
});

test('the student is shown the wrong questions before the advice', () => {
    const markdown = mistakeSummaryMarkdown([
        {
            subject: 'Maths',
            term: 'term2',
            mistakes: [
                {
                    number: '3',
                    question: 'Solve 2x = 8',
                    yourAnswer: 'x = 8',
                    correctAnswer: 'x = 4'
                }
            ]
        }
    ]);

    assert.match(
        markdown,
        /\*\*What went wrong in your marked papers\*\*/
    );
    assert.match(markdown, /\*\*Maths · Term 2\*\*/);
    assert.match(markdown, /Q3 — Solve 2x = 8/);
    assert.match(markdown, /you wrote: x = 8/);
    assert.match(markdown, /correct: x = 4/);
});

test('a paper with nothing wrong says so, and no paper says nothing', () => {
    assert.equal(mistakeSummaryMarkdown([]), '');

    assert.match(
        mistakeSummaryMarkdown([
            {
                subject: 'Maths',
                term: 'term1',
                mistakes: []
            }
        ]),
        /nothing was marked wrong/
    );
});
