//Tests for the on-demand lesson text reader.
//
//The rule this file protects: a lesson that was never read is read the
//first time anything needs its text, so a teacher's course upload does not
//stay "scanned, no assistant" when the file itself is perfectly readable.
//A read that finds nothing is remembered, so the paid call happens once; a
//read that fails is not remembered, so a burst of provider trouble does not
//switch a lesson's assistant off for good.
//
//The modules around it (storage, pdf, ai) are stubbed, so no bucket and no
//API key are involved. Run with: node --test

const { test, beforeEach } = require('node:test');

const assert = require('node:assert/strict');

const path = require('node:path');

function resolved(relativeFile) {
    return require.resolve(
        path.join(__dirname, relativeFile)
    );
}

//what the stubs did, reset before every test
const calls = {
    reads: 0,
    parses: 0,
    transcriptions: 0
};

let parseResult = '';
let parseError = null;
let transcriptionResult = '';
let transcriptionError = null;

require.cache[resolved('../../shared/storage')] = {
    id: resolved('../../shared/storage'),
    filename: resolved('../../shared/storage'),
    loaded: true,
    exports: {
        getStorageDriver: () => ({ provider: 'test' }),
        readObjectBuffer: async () => {
            calls.reads += 1;

            return Buffer.from('%PDF-1.4 test');
        }
    }
};

require.cache[resolved('../../shared/pdf')] = {
    id: resolved('../../shared/pdf'),
    filename: resolved('../../shared/pdf'),
    loaded: true,
    exports: {
        extractPdfText: async () => {
            calls.parses += 1;

            if (parseError) {
                throw parseError;
            }

            return parseResult;
        }
    }
};

require.cache[resolved('../../shared/ai')] = {
    id: resolved('../../shared/ai'),
    filename: resolved('../../shared/ai'),
    loaded: true,
    exports: {
        transcribeDocument: async () => {
            calls.transcriptions += 1;

            if (transcriptionError) {
                throw transcriptionError;
            }

            return transcriptionResult;
        }
    }
};

const {
    ensureMaterialText
} = require('./materialText');

function makeMaterial(overrides = {}) {
    const material = {
        _id: 'material-1',
        storageKey: 'materials/physics/grade-10/unit-01/lesson-01/a.pdf',
        sourceKind: 'pdf',
        extractedText: '',
        textExtractedAt: null,
        saved: 0,

        async save() {
            material.saved += 1;

            return material;
        },

        ...overrides
    };

    return material;
}

beforeEach(() => {
    calls.reads = 0;
    calls.parses = 0;
    calls.transcriptions = 0;

    parseResult = '';
    parseError = null;
    transcriptionResult = '';
    transcriptionError = null;
});

test('a lesson that already has text is not read again', async () => {
    const material = makeMaterial({
        extractedText: 'Photosynthesis turns light into sugar.'
    });

    const text = await ensureMaterialText(material);

    assert.equal(
        text,
        'Photosynthesis turns light into sugar.'
    );

    assert.equal(calls.reads, 0);
    assert.equal(calls.transcriptions, 0);
    assert.equal(material.saved, 0);
});

test('a text-layer PDF is parsed locally and stored', async () => {
    parseResult = 'Unit 1: algebra.';

    const material = makeMaterial();

    const text = await ensureMaterialText(material);

    assert.equal(text, 'Unit 1: algebra.');
    assert.equal(calls.reads, 1);
    assert.equal(calls.parses, 1);

    //the local parse is the whole read: no model call is spent
    assert.equal(calls.transcriptions, 0);

    assert.equal(material.extractedText, 'Unit 1: algebra.');
    assert.ok(material.textExtractedAt instanceof Date);
    assert.equal(material.saved, 1);
});

test('a scan with no text layer falls back to reading the page', async () => {
    parseResult = '';

    transcriptionResult = 'Scanned page: the water cycle.';

    const material = makeMaterial();

    const text = await ensureMaterialText(material);

    assert.equal(text, 'Scanned page: the water cycle.');
    assert.equal(calls.parses, 1);
    assert.equal(calls.transcriptions, 1);
    assert.equal(material.saved, 1);
});

test('a photo is read by the model without parsing it', async () => {
    transcriptionResult = 'A photographed page about fractions.';

    const material = makeMaterial({ sourceKind: 'image' });

    const text = await ensureMaterialText(material);

    assert.equal(
        text,
        'A photographed page about fractions.'
    );

    assert.equal(calls.parses, 0);
    assert.equal(calls.transcriptions, 1);
});

test('a page that genuinely holds no text is remembered', async () => {
    parseResult = '';
    transcriptionResult = '';

    const material = makeMaterial();

    assert.equal(await ensureMaterialText(material), '');

    //stamped even though it found nothing, so the model is not asked twice
    assert.ok(material.textExtractedAt instanceof Date);
    assert.equal(material.saved, 1);

    const second = await ensureMaterialText(material);

    assert.equal(second, '');
    assert.equal(calls.reads, 1);
    assert.equal(calls.transcriptions, 1);
});

test('a failed read is left unstamped so it can be retried', async () => {
    parseResult = '';
    transcriptionError = Object.assign(
        new Error('high demand'),
        { status: 503 }
    );

    const material = makeMaterial();

    assert.equal(await ensureMaterialText(material), '');

    assert.equal(material.textExtractedAt, null);
    assert.equal(material.saved, 0);

    //the next visit tries again rather than reading the row as textless
    transcriptionError = null;
    transcriptionResult = 'Read on the retry.';

    assert.equal(
        await ensureMaterialText(material),
        'Read on the retry.'
    );

    assert.equal(calls.reads, 2);
});

test('an unreadable file answers with no text rather than throwing', async () => {
    parseError = new Error('corrupt PDF');

    const material = makeMaterial();

    assert.equal(await ensureMaterialText(material), '');
    assert.equal(material.textExtractedAt, null);
});

test('a missing material answers with no text', async () => {
    assert.equal(await ensureMaterialText(null), '');
});
