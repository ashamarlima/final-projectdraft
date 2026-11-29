//Endpoint tests for GET /api/v1/achievements (the stats the badge rules
//are evaluated against).
//
//The real Express route and JWT auth middleware run against stubbed
//User/Note/QuizAttempt/VideoInteraction/Chat models, so no database is
//needed. Run with: npm test

const {
    test,
    before,
    after,
    beforeEach
} = require('node:test');

const assert = require('node:assert/strict');

const path = require('node:path');

const jwt = require('jsonwebtoken');

const express = require('express');

process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'achievements-test-secret';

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

const STUDENT_ID = 'cccccccccccccccccccccccc';
const MISSING_ID = 'dddddddddddddddddddddddd';
const OTHER_ID = 'eeeeeeeeeeeeeeeeeeeeeeee';

const baseUsers = {
    [STUDENT_ID]: {
        _id: STUDENT_ID,
        name: 'Sam Student',
        status: 'active',
        role: 'student',
        xp: 950
    },
    [OTHER_ID]: {
        _id: OTHER_ID,
        name: 'Rae Roommate',
        status: 'active',
        role: 'student',
        xp: 100
    }
};

//awaitable AND chainable, because protect() awaits findById() directly
//while the controller's ?user= lookup chains .select('xp').lean()
function userDoc(id) {
    const doc = baseUsers[id] || null;

    const query = {
        select: () => query,
        lean: () => Promise.resolve(doc),
        then: (resolve, reject) =>
            Promise.resolve(doc).then(resolve, reject)
    };

    return query;
}

const fakeUsers = {
    findById(id) {
        return userDoc(id);
    }
};

//the controller chains .select(...).lean() onto every find, so the fakes
//answer with the same chain shape
function queryOf(docs) {
    return {
        select: () => ({
            lean: () => Promise.resolve(docs)
        })
    };
}

//the stores the fakes read from, reset before each test
const notes = [];
const attempts = [];
const videos = [];
const chats = [];

stubModule('features/users/models/userModels.js', fakeUsers);

stubModule('features/notes/models/Note.js', {
    find: (filter) =>
        queryOf(
            notes.filter(
                (doc) =>
                    String(doc.user) === String(filter.user)
            )
        )
});

stubModule('features/quizzes/models/QuizAttempt.js', {
    find: (filter) =>
        queryOf(
            attempts.filter(
                (doc) =>
                    String(doc.user) ===
                        String(filter.user) &&
                    doc.submittedAt
            )
        )
});

stubModule('features/videos/models/VideoInteraction.js', {
    find: (filter) =>
        queryOf(
            videos.filter(
                (doc) =>
                    String(doc.studentId) ===
                        String(filter.studentId) &&
                    (doc.durationSeconds || 0) > 0
            )
        )
});

stubModule('features/chat/models/Chat.js', {
    find: (filter) =>
        queryOf(
            chats.filter(
                (doc) =>
                    String(doc.user) === String(filter.user)
            )
        )
});

const router = require('./achievementRoutes');

const app = express();

app.use(express.json());
app.use('/api/v1/achievements', router);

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

beforeEach(() => {
    notes.length = 0;
    attempts.length = 0;
    videos.length = 0;
    chats.length = 0;
});

const tokenFor = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET);

async function request(url, { token } = {}) {
    const headers = {};

    if (token !== null) {
        headers.Authorization = `Bearer ${
            token || tokenFor(STUDENT_ID)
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

const DAY1 = '2026-11-20T10:00:00.000Z';
const DAY2 = '2026-11-21T10:00:00.000Z';
const DAY3 = '2026-11-22T10:00:00.000Z';

//authorization ---------------------------------------------

test('the stats require an Authorization header', async () => {
    const result = await request('/api/v1/achievements', {
        token: null
    });

    assert.equal(result.status, 401);
});

test('a token for a deleted account is refused', async () => {
    const result = await request('/api/v1/achievements', {
        token: tokenFor(MISSING_ID)
    });

    assert.equal(result.status, 401);
});

//the stats math ---------------------------------------------

test('computes the stats from the student records', async () => {
    notes.push(
        { user: STUDENT_ID, updatedAt: DAY1 },
        { user: STUDENT_ID, updatedAt: DAY2 }
    );

    attempts.push(
        //a perfect note quiz: 5 of 5
        {
            user: STUDENT_ID,
            correct: 5,
            questions: [{}, {}, {}, {}, {}],
            material: null,
            submittedAt: DAY2
        },
        //a lesson quiz that is not perfect: 3 of 5
        {
            user: STUDENT_ID,
            correct: 3,
            questions: [{}, {}, {}, {}, {}],
            material: 'aaaaaaaaaaaaaaaaaaaaaaaa',
            submittedAt: DAY3
        },
        //an unsubmitted attempt never counts
        {
            user: STUDENT_ID,
            correct: null,
            questions: [{}],
            material: null,
            submittedAt: null
        }
    );

    videos.push(
        //the same video reported twice: counted once, time summed
        {
            studentId: STUDENT_ID,
            videoId: 'v1',
            durationSeconds: 600,
            updatedAt: DAY1
        },
        {
            studentId: STUDENT_ID,
            videoId: 'v1',
            durationSeconds: 300,
            updatedAt: DAY3
        },
        {
            studentId: STUDENT_ID,
            videoId: 'v2',
            durationSeconds: 1200,
            updatedAt: DAY3
        },
        //a click with no accepted watch time never counts
        {
            studentId: STUDENT_ID,
            videoId: 'v3',
            durationSeconds: 0,
            updatedAt: DAY3
        }
    );

    for (let index = 0; index < 5; index++) {
        chats.push({ user: STUDENT_ID, createdAt: DAY3 });
    }

    const result = await request('/api/v1/achievements');

    assert.equal(result.status, 200);

    assert.deepEqual(result.data.stats, {
        level: 10,
        xp: 950,
        notesCount: 2,
        quizAttempts: 2,
        quizPerfect: true,
        lessonsQuizzed: 1,
        videosWatched: 2,
        watchSecondsTotal: 2100,
        aiMessages: 5,
        daysActive: 3
    });
});

test('a quiz below 100% does not count as perfect', async () => {
    attempts.push({
        user: STUDENT_ID,
        correct: 4,
        questions: [{}, {}, {}, {}, {}],
        material: null,
        submittedAt: DAY1
    });

    const result = await request('/api/v1/achievements');

    assert.equal(result.status, 200);
    assert.equal(result.data.stats.quizPerfect, false);
    assert.equal(result.data.stats.quizAttempts, 1);
});

test('a fresh account reads zeros beside its level and xp', async () => {
    const result = await request('/api/v1/achievements');

    assert.equal(result.status, 200);
    assert.deepEqual(result.data.stats, {
        level: 10,
        xp: 950,
        notesCount: 0,
        quizAttempts: 0,
        quizPerfect: false,
        lessonsQuizzed: 0,
        videosWatched: 0,
        watchSecondsTotal: 0,
        aiMessages: 0,
        daysActive: 0
    });
});

//?user=<id> (the profile popup's member stats) -------------------------

test('?user= reads the named account instead of the requester', async () => {
    notes.push({ user: OTHER_ID, updatedAt: DAY1 });

    const result = await request(
        `/api/v1/achievements?user=${OTHER_ID}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.stats.xp, 100);
    assert.equal(result.data.stats.level, 2);
    assert.equal(result.data.stats.notesCount, 1);
});

test('?user= with an unknown account is a 404', async () => {
    const result = await request(
        `/api/v1/achievements?user=${MISSING_ID}`
    );

    assert.equal(result.status, 404);
});

test('?user= with a malformed id is a 400', async () => {
    const result = await request(
        '/api/v1/achievements?user=not-an-id'
    );

    assert.equal(result.status, 400);
});

