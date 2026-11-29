//Endpoint tests for the subject catalogue
//(GET/POST /api/v1/subjects, GET/PUT/DELETE /api/v1/subjects/:id).
//
//The real Express routes and JWT auth middleware run against stubbed
//Subject and User models, so no database is needed. Run with: npm test

const {
    test,
    before,
    after,
    beforeEach
} = require('node:test');

const assert =
    require('node:assert/strict');

const path = require('node:path');

const jwt = require('jsonwebtoken');

const express = require('express');

process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    'subjects-test-secret';

const SERVER_ROOT = path.join(
    __dirname,
    '..',
    '..',
    '..'
);

function stubModule(relativeFile, value) {
    const resolved = require.resolve(
        path.join(SERVER_ROOT, relativeFile)
    );

    require.cache[resolved] = {
        id: resolved,
        filename: resolved,
        loaded: true,
        exports: value
    };
}

const ADMIN_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const TEACHER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const STUDENT_ID = 'cccccccccccccccccccccccc';
const MISSING_ID = 'dddddddddddddddddddddddd';

const baseUsers = {
    [ADMIN_ID]: {
        _id: ADMIN_ID,
        name: 'System Admin',
        status: 'active',
        role: 'admin'
    },
    [TEACHER_ID]: {
        _id: TEACHER_ID,
        name: 'Tina Teacher',
        status: 'active',
        role: 'teacher'
    },
    [STUDENT_ID]: {
        _id: STUDENT_ID,
        name: 'Sam Student',
        status: 'active',
        role: 'student'
    }
};

const fakeUsers = {
    findById(id) {
        return Promise.resolve(
            baseUsers[id] || null
        );
    }
};

//A term the fake stores the way the real model would: a course description,
//and no score -- a mark belongs to a student rather than to the subject.
function storedTerm(term = {}) {
    return {
        description: term?.description || ''
    };
}

//malformed ids are rejected before a query, so the fake only has to guard
//the same way the real driver would
function assertValidId(id) {
    if (!/^[0-9a-f]{24}$/.test(String(id))) {
        const error = new Error('Cast to ObjectId failed');
        error.name = 'CastError';

        throw error;
    }
}

//real 24-hex ids, because a malformed id is refused before any query and
//the fake guards the same way
let subjectIdCounter = 0;

const nextSubjectId = () =>
    String(++subjectIdCounter).padStart(24, '0');

const fakeSubjectModel = {
    store: new Map(),

    find(filter = {}) {
        return {
            sort: () =>
                Promise.resolve(
                    [...this.store.values()]
                        .filter((subject) => {
                            if (filter.teacher === null) {
                                return subject.teacher === null;
                            }

                            return true;
                        })
                        .sort((first, second) =>
                            first.name.localeCompare(
                                second.name
                            )
                        )
                )
        };
    },

    findById(id) {
        assertValidId(id);

        return Promise.resolve(
            fakeSubjectModel.store.get(String(id)) ||
                null
        );
    },

    async create(payload) {
        const duplicate = [
            ...fakeSubjectModel.store.values()
        ].find(
            (subject) => subject.name === payload.name
        );

        if (duplicate) {
            const error = new Error('duplicate key');
            error.code = 11000;

            throw error;
        }

        const id = nextSubjectId();

        const subject = {
            _id: id,
            name: payload.name,
            teacher: payload.teacher ?? null,
            term1: storedTerm(payload.term1),
            term2: storedTerm(payload.term2)
        };

        fakeSubjectModel.store.set(id, subject);

        return subject;
    },

    async findByIdAndUpdate(id, update) {
        assertValidId(id);

        const existing = fakeSubjectModel.store.get(
            String(id)
        );

        if (!existing) {
            return null;
        }

        if (update.name && update.name !== existing.name) {
            const duplicate = [
                ...fakeSubjectModel.store.values()
            ].find(
                (subject) =>
                    subject.name === update.name
            );

            if (duplicate) {
                const error = new Error('duplicate key');
                error.code = 11000;

                throw error;
            }
        }

        const updated = {
            ...existing,
            ...(update.name
                ? { name: update.name }
                : {}),
            ...(update.term1
                ? { term1: storedTerm(update.term1) }
                : {}),
            ...(update.term2
                ? { term2: storedTerm(update.term2) }
                : {})
        };

        fakeSubjectModel.store.set(
            String(id),
            updated
        );

        return updated;
    },

    async findByIdAndDelete(id) {
        assertValidId(id);

        const existing = fakeSubjectModel.store.get(
            String(id)
        );

        if (!existing) {
            return null;
        }

        fakeSubjectModel.store.delete(String(id));

        return existing;
    }
};

stubModule(
    'features/users/models/userModels.js',
    fakeUsers
);

stubModule(
    'features/subjects/models/Subject.js',
    fakeSubjectModel
);

const router = require('./subjectRoutes');

function buildApp() {
    const app = express();

    app.use(express.json());
    app.use('/api/v1/subjects', router);

    return app;
}

let server;
let baseUrl;

before(async () => {
    const app = buildApp();

    await new Promise((resolve, reject) => {
        server = app.listen(0, resolve);
        server.on('error', reject);
    });

    baseUrl =
        `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve) =>
        server.close(resolve)
    );
});

beforeEach(() => {
    fakeSubjectModel.store.clear();
});

const tokenFor = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET);

const adminToken = () => tokenFor(ADMIN_ID);

async function request(
    method,
    url,
    { body, token } = {}
) {
    const headers = {
        'Content-Type': 'application/json'
    };

    if (token !== null) {
        headers.Authorization = `Bearer ${
            token || adminToken()
        }`;
    }

    const response = await fetch(
        `${baseUrl}${url}`,
        {
            method,
            headers,
            ...(body
                ? { body: JSON.stringify(body) }
                : {})
        }
    );

    const data = await response
        .json()
        .catch(() => null);

    return { status: response.status, data };
}

async function seedSubject(overrides = {}) {
    const result = await request(
        'POST',
        '/api/v1/subjects',
        {
            body: {
                name: 'Mathematics',
                term1: { description: 'Algebra' },
                term2: { description: 'Geometry' },
                ...overrides
            }
        }
    );

    return result;
}

//authorization ---------------------------------------------

test('the list requires an Authorization header', async () => {
    const result = await request(
        'GET',
        '/api/v1/subjects',
        { token: null }
    );

    assert.equal(result.status, 401);
});

test('a teacher may read the catalogue and post their own course', async () => {
    const read = await request('GET', '/api/v1/subjects', {
        token: tokenFor(TEACHER_ID)
    });

    assert.equal(read.status, 200);

    const write = await request('POST', '/api/v1/subjects', {
        token: tokenFor(TEACHER_ID),
        body: { name: 'Science' }
    });

    assert.equal(write.status, 201);
    assert.equal(write.data.subject.teacher, TEACHER_ID);

    //a teacher course is not part of the school-wide catalogue
    const catalogue = await request(
        'GET',
        '/api/v1/subjects',
        { token: tokenFor(TEACHER_ID) }
    );

    assert.deepEqual(catalogue.data.subjects, []);
});

test('a student may read the catalogue but not create', async () => {
    await seedSubject({ name: 'Mathematics' });

    const read = await request('GET', '/api/v1/subjects', {
        token: tokenFor(STUDENT_ID)
    });

    assert.equal(read.status, 200);

    assert.deepEqual(
        read.data.subjects.map((subject) => subject.name),
        ['Mathematics']
    );

    const write = await request('POST', '/api/v1/subjects', {
        token: tokenFor(STUDENT_ID),
        body: { name: 'Science' }
    });

    assert.equal(write.status, 403);
});

//create ----------------------------------------------------

test('create stores the course description for each term', async () => {
    const result = await seedSubject();

    assert.equal(result.status, 201);

    assert.equal(result.data.subject.name, 'Mathematics');
    assert.equal(result.data.subject.term1.description, 'Algebra');
    assert.equal(result.data.subject.term2.description, 'Geometry');

    //a mark belongs to a student, so no score is stored on the subject
    assert.equal(result.data.subject.term1.score, undefined);
});

test('a term with nothing written reads as an empty description', async () => {
    const result = await seedSubject({
        name: 'Science',
        term1: {},
        term2: { description: 'Not started' }
    });

    assert.equal(result.status, 201);
    assert.equal(result.data.subject.term1.description, '');
    assert.equal(result.data.subject.term2.description, 'Not started');
});

test('a term that is not an object is refused', async () => {
    const result = await seedSubject({
        term1: 'Algebra'
    });

    assert.equal(result.status, 400);

    assert.equal(
        result.data.message,
        'Term 1 must include a description'
    );
});

test('create requires a name', async () => {
    const result = await request('POST', '/api/v1/subjects', {
        body: { name: '   ' }
    });

    assert.equal(result.status, 400);
    assert.equal(result.data.message, 'Subject name is required');
});

test('a duplicate name is a client error, not a 500', async () => {
    await seedSubject();

    const result = await seedSubject();

    assert.equal(result.status, 400);

    assert.equal(
        result.data.message,
        'A subject with that name already exists'
    );
});

//read ------------------------------------------------------

test('the list is sorted by name', async () => {
    await seedSubject({ name: 'Science' });
    await seedSubject({ name: 'English' });

    const result = await request(
        'GET',
        '/api/v1/subjects'
    );

    assert.equal(result.status, 200);

    assert.deepEqual(
        result.data.subjects.map((subject) => subject.name),
        ['English', 'Science']
    );
});

test('one subject is addressable by id', async () => {
    const created = await seedSubject();
    const id = created.data.subject._id;

    const result = await request(
        'GET',
        `/api/v1/subjects/${id}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.subject.name, 'Mathematics');
});

test('an unknown id answers 404', async () => {
    const result = await request(
        'GET',
        `/api/v1/subjects/${MISSING_ID}`
    );

    assert.equal(result.status, 404);
    assert.equal(result.data.message, 'Subject not found');
});

//update ----------------------------------------------------

test('update replaces one term and leaves the other alone', async () => {
    const created = await seedSubject();
    const id = created.data.subject._id;

    const result = await request(
        'PUT',
        `/api/v1/subjects/${id}`,
        {
            body: {
                term2: {
                    description: 'Geometry, revised'
                }
            }
        }
    );

    assert.equal(result.status, 200);
    assert.equal(
        result.data.subject.term2.description,
        'Geometry, revised'
    );

    //the term that was not sent is untouched
    assert.equal(result.data.subject.term1.description, 'Algebra');
});

test('update refuses an empty name', async () => {
    const created = await seedSubject();
    const id = created.data.subject._id;

    const result = await request(
        'PUT',
        `/api/v1/subjects/${id}`,
        { body: { name: '  ' } }
    );

    assert.equal(result.status, 400);
    assert.equal(result.data.message, 'Subject name is required');
});

test('update refuses an empty request', async () => {
    const created = await seedSubject();
    const id = created.data.subject._id;

    const result = await request(
        'PUT',
        `/api/v1/subjects/${id}`,
        { body: {} }
    );

    assert.equal(result.status, 400);
    assert.equal(result.data.message, 'Nothing to update');
});

//delete ----------------------------------------------------

test('delete removes the subject', async () => {
    const created = await seedSubject();
    const id = created.data.subject._id;

    const removed = await request(
        'DELETE',
        `/api/v1/subjects/${id}`
    );

    assert.equal(removed.status, 200);

    const gone = await request(
        'GET',
        `/api/v1/subjects/${id}`
    );

    assert.equal(gone.status, 404);
});

test('deleting an unknown subject answers 404', async () => {
    const result = await request(
        'DELETE',
        `/api/v1/subjects/${MISSING_ID}`
    );

    assert.equal(result.status, 404);
});
