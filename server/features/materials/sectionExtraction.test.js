const test = require('node:test');
const assert = require('node:assert/strict');

const {
    MAX_CHUNK_CHARS,
    chunkPages,
    cleanOptions,
    cleanSections
} = require('./sectionExtraction');

test('chunkPages keeps pages together while they fit', () => {
    const chunks = chunkPages([
        { page: 1, text: 'a'.repeat(100) },
        { page: 2, text: 'b'.repeat(100) }
    ]);

    assert.equal(chunks.length, 1);

    assert.deepEqual(
        chunks[0].map((page) => page.page),
        [1, 2]
    );
});

test('chunkPages starts a new chunk when the next page does not fit', () => {
    const chunks = chunkPages([
        { page: 1, text: 'a'.repeat(MAX_CHUNK_CHARS) },
        { page: 2, text: 'hello' }
    ]);

    assert.equal(chunks.length, 2);

    assert.deepEqual(
        chunks[0].map((page) => page.page),
        [1]
    );

    assert.deepEqual(
        chunks[1].map((page) => page.page),
        [2]
    );
});

test('chunkPages splits a page larger than one prompt', () => {
    const chunks = chunkPages([
        {
            page: 3,
            text: 'b'.repeat(MAX_CHUNK_CHARS * 2 + 10)
        }
    ]);

    assert.equal(chunks.length, 3);
    assert.ok(
        chunks.every((chunk) =>
            chunk.every((page) => page.page === 3)
        )
    );
});

test('cleanSections drops duplicates and invalid pages', () => {
    const cleaned = cleanSections(
        [
            {
                kind: 'question',
                title: ' Question 4 ',
                page: '2',
                text: 'Explain why chlorophyll is green.'
            },
            {
                kind: 'question',
                title: 'Question 4',
                page: 2,
                text: 'Explain why chlorophyll is green.'
            },
            {
                kind: 'heading',
                title: 'Photosynthesis',
                page: 99,
                text: 'Plants make food.'
            }
        ],
        [{ page: 1 }, { page: 2 }]
    );

    assert.equal(cleaned.length, 2);

    assert.deepEqual(cleaned[0], {
        kind: 'question',
        title: 'Question 4',
        page: 2,
        text: 'Explain why chlorophyll is green.',
        options: []
    });

    //a page the model invented is not allowed to place a click target
    assert.deepEqual(cleaned[1], {
        kind: 'section',
        title: 'Photosynthesis',
        page: null,
        text: 'Plants make food.',
        options: []
    });
});

test('cleanOptions normalises labels and strips printed letters', () => {
    const options = cleanOptions([
        { label: 'a', text: 'A. Oxygen' },
        { label: 'B', text: 'Carbon dioxide' },
        'C. Nitrogen',
        { label: 'D', text: 'Oxygen' }
    ]);

    assert.deepEqual(options, [
        { label: 'A', text: 'Oxygen' },
        { label: 'B', text: 'Carbon dioxide' },
        { label: 'C', text: 'Nitrogen' }
    ]);
});

test('cleanSections attaches options only to questions', () => {
    const [question, section] = cleanSections(
        [
            {
                kind: 'question',
                title: 'Question 2',
                page: 1,
                text: 'Which gas do plants absorb?',
                options: [
                    { label: 'A', text: 'Oxygen' },
                    { label: 'B', text: 'Carbon dioxide' }
                ]
            },
            {
                kind: 'section',
                title: 'Respiration',
                page: 1,
                text: 'Plants also respire.',
                options: [{ label: 'A', text: 'Ignored' }]
            }
        ],
        [{ page: 1 }]
    );

    assert.deepEqual(question.options, [
        { label: 'A', text: 'Oxygen' },
        { label: 'B', text: 'Carbon dioxide' }
    ]);

    assert.deepEqual(section.options, []);
});

test('cleanSections uses the first line when the model omits a title', () => {
    const [section] = cleanSections(
        [
            {
                kind: 'section',
                title: '',
                page: 1,
                text: 'The water cycle\nWater moves.'
            }
        ],
        [{ page: 1 }]
    );

    assert.equal(section.title, 'The water cycle');
});
