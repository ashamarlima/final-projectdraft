//Endpoint tests for teacher courses and student registrations.
//
//A teacher posts an ordinary Subject row that carries its owner; a student
//asks to join it, and the owner approves or denies. The general catalogue
//must stay separate, which is the other half of what is checked here.
//
//The real Express routes and JWT middleware run against stub models, so no
//database is needed. Run with: npm test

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
    'teacher-courses-test-secret';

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
const OTHER_TEACHER_ID = 'eeeeeeeeeeeeeeeeeeeeeeee';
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
        email: 'tina@example.com',
        status: 'active',
        role: 'teacher'
    },
    [OTHER_TEACHER_ID]: {
        _id: OTHER_TEACHER_ID,
        name: 'Omar Other',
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

let subjectIdCounter = 0;

const nextSubjectId = () =>
    String(++subjectIdCounter).padStart(24, '0');

function assertValidId(id) {
    if (!/^[0-9a-f]{24}$/.test(String(id))) {
        const error = new Error('Cast to ObjectId failed');
        error.name = 'CastError';

        throw error;
    }
}

//A stored subject document. `save` writes the same object back, which is
//all the controller needs for an enrolment change.
function makeSubject(payload) {
    return {
        _id: nextSubjectId(),
        name: payload.name,
        teacher: payload.teacher ?? null,
        term1: {
            description: payload.term1?.description || ''
        },
        term2: {
            description: payload.term2?.description || ''
        },
        enrollments: payload.enrollments || [],

        save() {
            fakeSubjectModel.store.set(
                this._id,
                this
            );

            return Promise.resolve(this);
        }
    };
}

function matchesFilter(subject, filter = {}) {
    if (filter.teacher === null) {
        return subject.teacher === null;
    }

    if (filter.teacher?.$ne === null) {
        return subject.teacher !== null;
    }

    if (filter.teacher !== undefined) {
        return (
            String(subject.teacher) ===
            String(filter.teacher)
        );
    }

    return true;
}

//The controller chains populate().sort() on a find, so the fake returns a
//thenable query with those two methods.
function queryFor(subjects) {
    return {
        populate() {
            return this;
        },

        sort() {
            return Promise.resolve(
                [...subjects].sort((first, second) =>
                    first.name.localeCompare(second.name)
                )
            );
        }
    };
}

const fakeSubjectModel = {
    store: new Map(),

    find(filter = {}) {
        return queryFor(
            [...this.store.values()].filter((subject) =>
                matchesFilter(subject, filter)
            )
        );
    },

    findById(id) {
        assertValidId(id);

        return Promise.resolve(
            this.store.get(String(id)) || null
        );
    },

    async create(payload) {
        const duplicate = [
            ...this.store.values()
        ].find(
            (subject) =>
                subject.name === payload.name &&
                String(subject.teacher) ===
                    String(payload.teacher ?? null)
        );

        if (duplicate) {
            const error = new Error('duplicate key');
            error.code = 11000;

            throw error;
        }

        const subject = makeSubject(payload);

        this.store.set(subject._id, subject);

        return subject;
    },

    async findByIdAndUpdate(id, update) {
        assertValidId(id);

        const existing = this.store.get(String(id));

        if (!existing) {
            return null;
        }

        Object.assign(existing, update);

        this.store.set(String(id), existing);

        return existing;
    },

    async findByIdAndDelete(id) {
        assertValidId(id);

        const existing = this.store.get(String(id));

        if (!existing) {
            return null;
        }

        this.store.delete(String(id));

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

const teacherToken = () => tokenFor(TEACHER_ID);
const studentToken = () => tokenFor(STUDENT_ID);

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
            token || teacherToken()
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

async function postCourse({
    token = teacherToken(),
    name = 'Mathematics'
} = {}) {
    return request('POST', '/api/v1/subjects', {
        token,
        body: { name, term1: { description: 'Algebra' } }
    });
}

async function enrolledCourse() {
    const created = await postCourse();
    const course = created.data.subject;

    await request(
        'POST',
        `/api/v1/subjects/${course._id}/enroll`,
        { token: studentToken() }
    );

    return course;
}

//posting ----------------------------------------------------

test('a teacher posts a course owned by that teacher', async () => {
    const result = await postCourse();

    assert.equal(result.status, 201);
    assert.equal(result.data.subject.name, 'Mathematics');
    assert.equal(
        result.data.subject.teacher,
        TEACHER_ID
    );
});

test('a general admin subject has no teacher and stays out of the courses', async () => {
    const adminPost = await request(
        'POST',
        '/api/v1/subjects',
        {
            token: tokenFor(ADMIN_ID),
            body: { name: 'Science' }
        }
    );

    assert.equal(adminPost.status, 201);
    assert.equal(adminPost.data.subject.teacher, null);

    await postCourse();

    const general = await request(
        'GET',
        '/api/v1/subjects'
    );

    assert.deepEqual(
        general.data.subjects.map(
            (subject) => subject.name
        ),
        ['Science']
    );

    const courses = await request(
        'GET',
        '/api/v1/subjects/courses',
        { token: studentToken() }
    );

    assert.deepEqual(
        courses.data.courses.map(
            (course) => course.name
        ),
        ['Mathematics']
    );
});

test('a student cannot post a course', async () => {
    const result = await postCourse({
        token: studentToken()
    });

    assert.equal(result.status, 403);
});

test('two teachers may post the same subject name', async () => {
    const first = await postCourse();

    const second = await postCourse({
        token: tokenFor(OTHER_TEACHER_ID)
    });

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
});

test('a teacher may post a subject the admin already has in general', async () => {
    const general = await request(
        'POST',
        '/api/v1/subjects',
        {
            token: tokenFor(ADMIN_ID),
            body: { name: 'Mathematics' }
        }
    );

    assert.equal(general.status, 201);

    //the same name, posted by the teacher, is their own course
    const course = await postCourse();

    assert.equal(course.status, 201);
    assert.equal(
        course.data.subject.teacher,
        TEACHER_ID
    );

    //the catalogue still holds the admin's general subject alone
    const catalogue = await request(
        'GET',
        '/api/v1/subjects'
    );

    assert.deepEqual(
        catalogue.data.subjects.map(
            (subject) => subject.name
        ),
        ['Mathematics']
    );
    assert.equal(
        catalogue.data.subjects[0].teacher,
        null
    );

    //and the student course list holds the teacher's alone
    const courses = await request(
        'GET',
        '/api/v1/subjects/courses',
        { token: studentToken() }
    );

    assert.deepEqual(
        courses.data.courses.map(
            (item) => item.name
        ),
        ['Mathematics']
    );
    assert.equal(
        courses.data.courses[0].teacher,
        TEACHER_ID
    );
});

test('one teacher cannot post the same subject twice', async () => {
    await postCourse();

    const duplicate = await postCourse();

    assert.equal(duplicate.status, 400);
    assert.equal(
        duplicate.data.message,
        'You have already posted a subject with that name'
    );
});

//the teaching list ------------------------------------------

test('the teaching list shows only the signed-in teacher\'s courses', async () => {
    await postCourse();

    await postCourse({
        token: tokenFor(OTHER_TEACHER_ID),
        name: 'Physics'
    });

    const result = await request(
        'GET',
        '/api/v1/subjects/teaching'
    );

    assert.equal(result.status, 200);
    assert.deepEqual(
        result.data.subjects.map(
            (subject) => subject.name
        ),
        ['Mathematics']
    );
});

//registration -----------------------------------------------

test('a student registers and their request waits as pending', async () => {
    const created = await postCourse();
    const course = created.data.subject;

    const result = await request(
        'POST',
        `/api/v1/subjects/${course._id}/enroll`,
        { token: studentToken() }
    );

    assert.equal(result.status, 201);
    assert.equal(result.data.status, 'pending');

    const teaching = await request(
        'GET',
        '/api/v1/subjects/teaching'
    );

    const enrolled = teaching.data.subjects[0];

    assert.equal(enrolled.enrollments.length, 1);
    assert.equal(
        enrolled.enrollments[0].student,
        STUDENT_ID
    );
    assert.equal(
        enrolled.enrollments[0].status,
        'pending'
    );
});

test('the same registration cannot be sent twice while it waits', async () => {
    const created = await postCourse();
    const course = created.data.subject;

    await request(
        'POST',
        `/api/v1/subjects/${course._id}/enroll`,
        { token: studentToken() }
    );

    const again = await request(
        'POST',
        `/api/v1/subjects/${course._id}/enroll`,
        { token: studentToken() }
    );

    assert.equal(again.status, 400);
});

test('a general subject refuses registrations', async () => {
    const adminPost = await request(
        'POST',
        '/api/v1/subjects',
        {
            token: tokenFor(ADMIN_ID),
            body: { name: 'Science' }
        }
    );

    const result = await request(
        'POST',
        `/api/v1/subjects/${adminPost.data.subject._id}/enroll`,
        { token: studentToken() }
    );

    assert.equal(result.status, 400);
});

//approval ---------------------------------------------------

test('the course owner approves and denies a registration', async () => {
    const course = await enrolledCourse();

    const approved = await request(
        'PUT',
        `/api/v1/subjects/${course._id}/enrollments/${STUDENT_ID}`,
        {
            body: { status: 'approved' }
        }
    );

    assert.equal(approved.status, 200);
    assert.equal(approved.data.status, 'approved');

    const teaching = await request(
        'GET',
        '/api/v1/subjects/teaching'
    );

    assert.equal(
        teaching.data.subjects[0].enrollments[0]
            .status,
        'approved'
    );

    const denied = await request(
        'PUT',
        `/api/v1/subjects/${course._id}/enrollments/${STUDENT_ID}`,
        {
            body: { status: 'denied' }
        }
    );

    assert.equal(denied.status, 200);
    assert.equal(denied.data.status, 'denied');
});

test('another teacher cannot answer a registration', async () => {
    const course = await enrolledCourse();

    const result = await request(
        'PUT',
        `/api/v1/subjects/${course._id}/enrollments/${STUDENT_ID}`,
        {
            token: tokenFor(OTHER_TEACHER_ID),
            body: { status: 'approved' }
        }
    );

    assert.equal(result.status, 403);
});

test('an unknown status is refused', async () => {
    const course = await enrolledCourse();

    const result = await request(
        'PUT',
        `/api/v1/subjects/${course._id}/enrollments/${STUDENT_ID}`,
        {
            body: { status: 'maybe' }
        }
    );

    assert.equal(result.status, 400);
});

test('a denied student may register again', async () => {
    const course = await enrolledCourse();

    await request(
        'PUT',
        `/api/v1/subjects/${course._id}/enrollments/${STUDENT_ID}`,
        {
            body: { status: 'denied' }
        }
    );

    const again = await request(
        'POST',
        `/api/v1/subjects/${course._id}/enroll`,
        { token: studentToken() }
    );

    assert.equal(again.status, 201);

    const teaching = await request(
        'GET',
        '/api/v1/subjects/teaching'
    );

    //one entry, reset to pending, not a second row for the same student
    assert.equal(
        teaching.data.subjects[0].enrollments.length,
        1
    );
    assert.equal(
        teaching.data.subjects[0].enrollments[0].status,
        'pending'
    );
});

test('an unknown course answers 404', async () => {
    const result = await request(
        'POST',
        `/api/v1/subjects/${MISSING_ID}/enroll`,
        { token: studentToken() }
    );

    assert.equal(result.status, 404);
});
