//Tests for the Subject model's term shape.
//
//No database is involved: the schema is applied to an in-memory document, so
//the real model can be instantiated directly. This is the counterpart to
//subjects.test.js, where the model is stubbed and the controller's
//validation is what is under test.

const {
    test
} = require('node:test');

const assert =
    require('node:assert/strict');

const Subject = require('./Subject');

test('a term holds a course description and no score', () => {
    const subject = new Subject({
        name: 'Mathematics',
        term1: { description: 'Algebra' },
        term2: { description: 'Geometry' }
    });

    assert.equal(subject.term1.description, 'Algebra');
    assert.equal(subject.term2.description, 'Geometry');

    //A mark belongs to a student, not to the subject, so the catalogue has
    //no score to store. A mark written here would describe nobody.
    assert.equal(subject.term1.score, undefined);
    assert.equal(subject.term2.score, undefined);
});

test('a term nobody wrote reads as an empty description', () => {
    const subject = new Subject({ name: 'Mathematics' });

    assert.equal(subject.term1.description, '');
    assert.equal(subject.term2.description, '');
});

test('a description is trimmed', () => {
    const subject = new Subject({
        name: 'Mathematics',
        term1: { description: '  Algebra  ' }
    });

    assert.equal(subject.term1.description, 'Algebra');
});

test('a subject with no name fails validation', () => {
    const subject = new Subject({});

    const error = subject.validateSync();

    assert.ok(error);
    assert.ok(error.errors.name);
});
