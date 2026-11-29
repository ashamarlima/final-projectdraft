#!/usr/bin/env node

//Move the app off its built-in subject lists and onto the subject
//catalogue, and off single per-subject scores and onto per-term marks.
//
//Three things used to be hard-coded or stored in the wrong place:
//
//  * a student's marks lived in three columns -- Math, Literature, Science --
//    on the user document. They now live in a `grades` list of
//    { subject, term1, term2 }, one entry per subject the school created.
//
//  * the lesson library accepted three subject names. It now accepts any
//    subject in the catalogue.
//
//  * each subject carried its own Term 1 / Term 2 score. A mark belongs to
//    a student, not to the subject (the subject is the same for everyone),
//    so those figures move to the student's grade list and the catalogue
//    keeps only the course descriptions.
//
//This script does the one-time repair:
//
//  1. Every subject name that existing data already uses -- the library's
//     distinct subjects and the three legacy grade columns -- is created in
//     the catalogue if it is not there yet, so nothing becomes unreachable.
//
//  2. Each user's legacy Math/Literature/Science marks become Term 1 marks
//     in their `grades` list, a grade stored as a single `score` becomes
//     that entry's Term 1 mark, and the three columns are unset.
//
//  3. The per-term scores stored on the subjects themselves are removed,
//     because a score there never described any one student. The course
//     descriptions are kept.
//
//It is safe to run more than once: a name that already exists is left
//alone, a grade already in the term shape is left alone, and a subject
//with no stored score has nothing to drop.
//
//NOTE ON NAMES: the old grade columns and the old library names did not
//quite agree -- the library said 'Natural Sciences' where the grades said
//'Science', and 'English' where the grades said 'Literature' (the mapping
//used to live in client/src/features/materials/subjects.js). No automatic
//merge is attempted, because that would be a guess: both spellings are
//created as separate subjects, and an admin can rename or remove the ones
//the school does not want from the Subjects page.
//
//Usage:
//   node scripts/migrateSubjects.js [--dry-run]
//
//Uses the same server/.env as the app.

const dotenv = require('dotenv');

dotenv.config();

const mongoose = require('mongoose');

const User = require('../features/users/models/userModels');
const LessonMaterial = require('../features/materials/models/LessonMaterial');
const Subject = require('../features/subjects/models/Subject');

const DRY_RUN = process.argv.includes('--dry-run');

//the three columns this script retires
const LEGACY_GRADE_COLUMNS = [
    'Math',
    'Literature',
    'Science'
];

function databaseUrl() {
    const url = process.env.Database_URL;
    const password = process.env.database_password;

    if (!url || !password) {
        console.error(
            'Database environment variables are missing from server/.env'
        );

        process.exit(1);
    }

    return url.replace('<DB_PASSWORD>', password);
}

//The three legacy columns this user still carries.
function legacyColumns(user) {
    return LEGACY_GRADE_COLUMNS.filter(
        (column) =>
            user[column] !== undefined && user[column] !== null
    );
}

//True when a stored grade is still the old { subject, score } shape.
function hasLegacyScore(user) {
    return (
        Array.isArray(user.grades) &&
        user.grades.some(
            (entry) => entry?.score !== undefined
        )
    );
}

//Turn one raw user document into the grade list the schema now expects.
//
//Two older shapes are folded in here: a grade stored as a single `score`
//becomes that entry's Term 1 mark, and the legacy columns become entries of
//their own. A user already in the new shape comes back unchanged.
function migratedGrades(user) {
    const grades = Array.isArray(user.grades)
        ? [...user.grades]
        : [];

    const withTerms = grades.map((entry) => {
        if (entry?.score === undefined) {
            return entry;
        }

        const { score, ...rest } = entry;

        return {
            ...rest,
            term1: entry.term1 ?? score,
            term2: entry.term2 ?? null
        };
    });

    for (const column of legacyColumns(user)) {
        const alreadyStored = withTerms.some(
            (entry) => entry.subject === column
        );

        if (!alreadyStored) {
            withTerms.push({
                subject: column,
                term1: user[column],
                term2: null
            });
        }
    }

    return withTerms;
}

async function migrate() {
    await mongoose.connect(databaseUrl());

    console.log('DB connection successful');

    // 1. the subject names existing data uses ---------------------------

    //The library's distinct subjects, read from the collection rather than
    //the (now gone) enum.
    const librarySubjects =
        await LessonMaterial.distinct('subject');

    //The legacy grade columns are not in the schema any more, so the raw
    //collection is read to see which of them a document still carries.
    const rawUsers = await User.collection.find({}).toArray();

    const usedGradeSubjects = new Set();

    for (const user of rawUsers) {
        for (const column of legacyColumns(user)) {
            usedGradeSubjects.add(column);
        }
    }

    const wanted = new Set([
        ...librarySubjects,
        ...usedGradeSubjects
    ]);

    const existing = new Set(
        (await Subject.find().select('name')).map(
            (subject) => subject.name
        )
    );

    const toCreate = [...wanted]
        .filter((name) => name && !existing.has(name))
        .sort();

    let created = 0;

    for (const name of toCreate) {
        if (DRY_RUN) {
            console.log(`  would create subject "${name}"`);
            created++;
            continue;
        }

        try {
            await Subject.create({ name });
            created++;

            console.log(`  created subject "${name}"`);
        } catch (error) {
            //a duplicate key means someone created it between the read and
            //the write, which is fine
            if (error.code === 11000) {
                continue;
            }

            console.error(
                `  failed to create "${name}": ${error.message}`
            );
        }
    }

    console.log(
        `Subjects: ${created} ${
            DRY_RUN ? 'to create' : 'created'
        }, ${existing.size} already present.`
    );

    // 2. the legacy grade columns and single scores ---------------------

    let moved = 0;
    let skipped = 0;

    for (const user of rawUsers) {
        const columns = legacyColumns(user);

        if (columns.length === 0 && !hasLegacyScore(user)) {
            skipped++;
            continue;
        }

        const grades = migratedGrades(user);

        if (DRY_RUN) {
            moved++;

            const detail = columns.length
                ? columns.join(', ')
                : 'the single score';

            console.log(
                `  would rewrite the grades for "${user.name}" ` +
                    `<${user.email}> (${detail})`
            );

            continue;
        }

        //unset is a no-op for a column the document does not carry, so a
        //user with only a single-score entry does not need a branch of
        //their own
        const unset = Object.fromEntries(
            LEGACY_GRADE_COLUMNS.map((column) => [column, ''])
        );

        try {
            await User.collection.updateOne(
                { _id: user._id },
                {
                    $set: { grades },
                    $unset: unset
                }
            );

            moved++;

            console.log(
                `  rewrote the grades for "${user.name}" ` +
                    `<${user.email}>`
            );
        } catch (error) {
            console.error(
                `  failed to migrate "${user.email}": ${error.message}`
            );
        }
    }

    console.log(
        `Users: ${moved} ${
            DRY_RUN ? 'to update' : 'updated'
        }, ${skipped} with nothing to move.`
    );

    // 3. the scores stored on the subjects themselves -------------------

    //The catalogue used to hold a Term 1 / Term 2 score of its own. That
    //figure was shared by every student, so it never described anyone;
    //marks live on the account instead (step 2). The course descriptions
    //are not touched.
    if (DRY_RUN) {
        console.log(
            'Subjects: would drop the per-term scores stored on the catalogue.'
        );
    } else {
        const result = await Subject.collection.updateMany(
            {},
            {
                $unset: {
                    'term1.score': '',
                    'term2.score': ''
                }
            }
        );

        console.log(
            `Subjects: dropped the stored term scores from ` +
                `${result.modifiedCount} record(s).`
        );
    }

    if (DRY_RUN) {
        console.log('Dry run: nothing was written.');
    }

    await mongoose.disconnect();
}

migrate()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error('Subject migration failed:', error);

        process.exit(1);
    });
