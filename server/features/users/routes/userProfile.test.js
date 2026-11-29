//Endpoint tests for GET /api/v1/users/:id/profile (the public profile the
//leaderboard, the class-management detail window and the poster dialog all
//open).
//
//The real Express routes and JWT auth middleware run against stubbed
//User/Class/Subject/Event/GradePaper models, so no database is needed.
//Run with: npm test

const {
    test,
    before,
    after
} = require('node:test');

const assert = require('node:assert/strict');

const path = require('node:path');

const jwt = require('jsonwebtoken');

const express = require('express');

process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'user-profile-test-secret';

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

const TEACHER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const STUDENT_ID = 'cccccccccccccccccccccccc';
const MISSING_ID = 'dddddddddddddddddddddddd';

const users = {
    [TEACHER_ID]: {
        _id: TEACHER_ID,
        name: 'Tina Teacher',
        email: 'tina@example.com',
        phone: '0901234567',
        avatar: '',
        cover: '',
        role: 'teacher',
        classroom: '12',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z'
    },
    [STUDENT_ID]: {
        _id: STUDENT_ID,
        name: 'Sam Student',
        email: 'sam@example.com',
        phone: '0907654321',
        avatar: '',
        cover: '',
        role: 'student',
        classroom: '12',
        status: 'active',
        xp: 412,
        createdAt: '2026-02-01T00:00:00.000Z'
    }
};

//a query fake that is also awaitable, because protect() awaits
//User.findById() directly while the controller chains .select().lean()
function docQuery(doc) {
    const query = {
        select: () => query,
        lean: () => Promise.resolve(doc),
        then: (resolve, reject) =>
            Promise.resolve(doc).then(resolve, reject)
    };

    return query;
}

function listQuery(docs) {
    const query = {
        select: () => query,
        sort: () => query,
        limit: () => query,
        populate: () => query,
        lean: () => Promise.resolve(docs)
    };

    return query;
}

stubModule('features/users/models/userModels.js', {
    findById: (id) => docQuery(users[id] || null)
});

stubModule('features/users/models/Class.js', {
    find: () =>
        listQuery([
            {
                _id: 'aaaaaaaaaaaaaaaaaaaaaa02',
                name: '12A3',
                grade: '12',
                students: [{}, {}, {}],
                teachers: [{ name: 'Tina Teacher' }]
            }
        ])
});

stubModule('features/subjects/models/Subject.js', {
    find: () => listQuery([])
});

stubModule('features/events/models/Event.js', {
    find: () =>
        listQuery([
            {
                _id: 'aaaaaaaaaaaaaaaaaaaaaa01',
                title: 'Sports day',
                description: 'On the field',
                startsAt: '2026-12-01T09:00:00.000Z',
                endsAt: null,
                mode: 'offline',
                location: 'Main field',
                meetingUrl: '',
                createdAt: '2026-11-01T00:00:00.000Z'
            }
        ])
});

stubModule('features/users/models/GradePaper.js', {});

const router = require('./userRoutes');

const app = express();

app.use(express.json());
app.use('/api/v1/users', router);

let server;
let baseUrl;

before(async () => {
    await new Promise((resolve, reject) => {
        server = app.listen(0, resolve);
        server.on('error', reject);
    });

    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
});

const tokenFor = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET);

async function request(url, { token } = {}) {
    const headers = {};

    if (token !== null) {
        headers.Authorization = `Bearer ${
            token || tokenFor(TEACHER_ID)
        }`;
    }

    const response = await fetch(`${baseUrl}${url}`, {
        headers
    });

    const data = await response
        .json()
        .catch(() => null);

    return { status: response.status, data };
}

test('the profile requires an Authorization header', async () => {
    const result = await request(
        `/api/v1/users/${STUDENT_ID}/profile`,
        { token: null }
    );

    assert.equal(result.status, 401);
});

test('an unknown member is a 404', async () => {
    const result = await request(
        `/api/v1/users/${MISSING_ID}/profile`
    );

    assert.equal(result.status, 404);
});

test("a student's profile carries the full contact fields and no posts", async () => {
    const result = await request(
        `/api/v1/users/${STUDENT_ID}/profile`
    );

    assert.equal(result.status, 200);

    const { profile } = result.data;

    assert.equal(profile.name, 'Sam Student');
    assert.equal(profile.email, 'sam@example.com');
    assert.equal(profile.phone, '0907654321');
    assert.equal(profile.role, 'student');
    assert.equal(profile.classroom, '12');
    assert.deepEqual(profile.events, []);
    assert.deepEqual(profile.courses, []);

    //the stats and roster the detail window mirrors from the profile page
    assert.equal(profile.xp, 412);
    assert.equal(profile.level, 5);
    assert.equal(profile.classes.length, 1);
    assert.equal(profile.classes[0].name, '12A3');
    assert.equal(profile.classes[0].studentCount, 3);
    assert.deepEqual(profile.classes[0].teachers, [
        'Tina Teacher'
    ]);
});

test("a teacher's profile also lists their posted events", async () => {
    const result = await request(
        `/api/v1/users/${TEACHER_ID}/profile`
    );

    assert.equal(result.status, 200);

    const { profile } = result.data;

    assert.equal(profile.role, 'teacher');
    assert.equal(profile.phone, '0901234567');
    assert.equal(profile.events.length, 1);
    assert.equal(profile.events[0].title, 'Sports day');
    assert.deepEqual(profile.courses, []);
});
