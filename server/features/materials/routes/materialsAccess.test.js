//Endpoint tests for the lesson library's read access.
//
//The rule this file exists to protect: a lesson PDF the admin uploaded is
//visible to every student in its grade, while one a teacher attached to
//their course is visible only to students that teacher approved. The list
//route is the single place that decides it (scopeToUser in the materials
//controller), and every other read path -- the signed view url, the lesson
//page, the AI tabs -- goes through the same scope, so a regression here
//would quietly publish a course's files.
//
//The real Express route, JWT middleware and controller run against stub
//models, so no database is needed. Run with: node --test

const {
    test,
    before,
    after
} = require('node:test');

const assert =
    require('node:assert/strict');

const path = require('node:path');

const jwt = require('jsonwebtoken');

const express = require('express');

process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    'materials-access-test-secret';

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
const PENDING_STUDENT_ID = 'dddddddddddddddddddddddd';

const COURSE_ID = '111111111111111111111111';
const PENDING_COURSE_ID = '222222222222222222222222';
const OTHER_COURSE_ID = '333333333333333333333333';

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
    [OTHER_TEACHER_ID]: {
        _id: OTHER_TEACHER_ID,
        name: 'Tomas Teacher',
        status: 'active',
        role: 'teacher'
    },
    [STUDENT_ID]: {
        _id: STUDENT_ID,
        name: 'Sam Student',
        status: 'active',
        role: 'student',
        classroom: '10'
    },
    [PENDING_STUDENT_ID]: {
        _id: PENDING_STUDENT_ID,
        name: 'Pia Pending',
        status: 'active',
        role: 'student',
        classroom: '10'
    }
};

const fakeUsers = {
    findById(id) {
        return Promise.resolve(
            baseUsers[id] || null
        );
    }
};

//two teacher courses: this student is approved into the first and still
//waiting on the second, and the other student is the other way round
const fakeSubjectModel = {
    courses: [
        {
            _id: COURSE_ID,
            name: 'Physics',
            teacher: TEACHER_ID,
            enrollments: [
                {
                    student: STUDENT_ID,
                    status: 'approved'
                },
                {
                    student: PENDING_STUDENT_ID,
                    status: 'pending'
                }
            ]
        },
        {
            _id: PENDING_COURSE_ID,
            name: 'Chemistry',
            teacher: TEACHER_ID,
            enrollments: [
                {
                    student: STUDENT_ID,
                    status: 'pending'
                },
                {
                    student: PENDING_STUDENT_ID,
                    status: 'approved'
                }
            ]
        },
        {
            _id: OTHER_COURSE_ID,
            name: 'Biology',
            teacher: OTHER_TEACHER_ID,
            enrollments: []
        }
    ],

    //scopeToCourse reads the one course a request named, which is what the
    //course learn page asks for
    findById(id) {
        return Promise.resolve(
            this.courses.find((course) =>
                sameId(course._id, id)
            ) || null
        );
    },

    //scopeToUser asks which courses carry an approved enrollment for the
    //viewer, then reads their ids
    find(filter = {}) {
        const match =
            filter.enrollments?.$elemMatch;

        const rows = this.courses.filter((course) => {
            if (!match) {
                return true;
            }

            return course.enrollments.some(
                (enrollment) =>
                    sameId(
                        enrollment.student,
                        match.student
                    ) &&
                    enrollment.status === match.status
            );
        });

        return {
            select: () => ({
                lean: () => Promise.resolve(rows)
            })
        };
    }
};

//one general-library file, one file per course, and one general file for
//another grade (which no Grade 10 student may see)
const materialRows = [
    {
        _id: 'm1',
        subject: 'Mathematics',
        grade: '10',
        unit: 1,
        lesson: 1,
        title: 'General algebra',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        originalName: 'algebra.pdf',
        publicUrl: '',
        createdAt: new Date('2026-01-01'),
        course: null,
        owner: null
    },
    {
        _id: 'm2',
        subject: 'Physics',
        grade: '10',
        unit: 1,
        lesson: 1,
        title: 'Physics course notes',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        originalName: 'physics.pdf',
        publicUrl: '',
        createdAt: new Date('2026-01-02'),
        course: COURSE_ID,
        owner: TEACHER_ID
    },
    {
        _id: 'm3',
        subject: 'Chemistry',
        grade: '10',
        unit: 1,
        lesson: 1,
        title: 'Chemistry course notes',
        mimeType: 'application/pdf',
        sizeBytes: 3072,
        originalName: 'chemistry.pdf',
        publicUrl: '',
        createdAt: new Date('2026-01-03'),
        course: PENDING_COURSE_ID,
        owner: TEACHER_ID
    },
    {
        _id: 'm4',
        subject: 'Mathematics',
        grade: '11',
        unit: 1,
        lesson: 1,
        title: 'Grade 11 general sheet',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
        originalName: 'algebra-11.pdf',
        publicUrl: '',
        createdAt: new Date('2026-01-04'),
        course: null,
        owner: null
    }
];

function sameId(first, second) {
    return (
        String(first ?? '') === String(second ?? '')
    );
}

//the slice of Mongo query language the list route actually builds: a
//grade, a subject, an owner, a course (an id, null, or {$in: [...]}), and
//the $or that opens a student's view to general files and their courses
function matchesFilter(row, filter = {}) {
    if (
        filter.grade !== undefined &&
        String(row.grade) !== String(filter.grade)
    ) {
        return false;
    }

    if (
        filter.subject !== undefined &&
        String(row.subject) !==
            String(filter.subject)
    ) {
        return false;
    }

    if (
        filter.owner !== undefined &&
        !sameId(row.owner, filter.owner)
    ) {
        return false;
    }

    if (filter.course !== undefined) {
        const clause = filter.course;

        if (clause && Array.isArray(clause.$in)) {
            if (
                !clause.$in.some((id) =>
                    sameId(row.course, id)
                )
            ) {
                return false;
            }
        } else if (!sameId(row.course, clause)) {
            return false;
        }
    }

    if (Array.isArray(filter.$or)) {
        return filter.$or.some((clause) =>
            matchesFilter(row, clause)
        );
    }

    return true;
}

const fakeMaterialModel = {
    find(filter = {}) {
        const rows = materialRows.filter((row) =>
            matchesFilter(row, filter)
        );

        //the controller chains .sort() on the find
        return {
            sort: () => Promise.resolve(rows)
        };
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

stubModule(
    'features/materials/models/LessonMaterial.js',
    fakeMaterialModel
);

const router = require('./materialRoutes');

function buildApp() {
    const app = express();

    app.use(express.json());
    app.use('/api/v1/materials', router);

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

const tokenFor = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET);

async function listMaterials(token, query = '') {
    const headers = {};

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(
        `${baseUrl}/api/v1/materials${query}`,
        { headers }
    );

    const data = await response
        .json()
        .catch(() => null);

    return { status: response.status, data };
}

//titles make the failure readable; the order is not what is under test
const titles = (data) =>
    (data?.materials || [])
        .map((material) => material.title)
        .sort();

test('an approved student sees the general library and their course', async () => {
    const result = await listMaterials(
        tokenFor(STUDENT_ID)
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'General algebra',
        'Physics course notes'
    ]);
});

test('a student still waiting on a course does not see its files', async () => {
    const result = await listMaterials(
        tokenFor(PENDING_STUDENT_ID)
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'Chemistry course notes',
        'General algebra'
    ]);
});

test('a student only ever sees files for their own grade', async () => {
    const result = await listMaterials(
        tokenFor(STUDENT_ID)
    );

    assert.equal(result.status, 200);

    assert.ok(
        !titles(result.data).includes(
            'Grade 11 general sheet'
        )
    );
});

test('the admin library holds general subjects only', async () => {
    const result = await listMaterials(
        tokenFor(ADMIN_ID)
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'General algebra',
        'Grade 11 general sheet'
    ]);
});

test('a teacher lists only the files they uploaded', async () => {
    const result = await listMaterials(
        tokenFor(TEACHER_ID)
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'Chemistry course notes',
        'Physics course notes'
    ]);
});

test('the lesson list requires a signed-in user', async () => {
    const result = await listMaterials(null);

    assert.equal(result.status, 401);
});

//The course learn page reads one course on purpose, so the list must hold
//that course's uploads and nothing from the general library -- even when a
//library subject shares the course's name.
test('a course read answers with that course only', async () => {
    const result = await listMaterials(
        tokenFor(STUDENT_ID),
        `?course=${COURSE_ID}`
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'Physics course notes'
    ]);
});

test('a course read is refused for a student still waiting', async () => {
    const result = await listMaterials(
        tokenFor(STUDENT_ID),
        `?course=${PENDING_COURSE_ID}`
    );

    assert.equal(result.status, 403);

    assert.match(
        result.data.message,
        /not approved/i
    );
});

test("a teacher cannot read another teacher's course", async () => {
    const result = await listMaterials(
        tokenFor(TEACHER_ID),
        `?course=${OTHER_COURSE_ID}`
    );

    assert.equal(result.status, 403);

    assert.match(result.data.message, /not yours/i);
});

test('an admin reads a named course, not just the general library', async () => {
    const result = await listMaterials(
        tokenFor(ADMIN_ID),
        `?course=${COURSE_ID}`
    );

    assert.equal(result.status, 200);

    assert.deepEqual(titles(result.data), [
        'Physics course notes'
    ]);
});

test('an unknown course id is a 404, not an empty shelf', async () => {
    const result = await listMaterials(
        tokenFor(STUDENT_ID),
        `?course=${'999999999999999999999999'}`
    );

    assert.equal(result.status, 404);
});
