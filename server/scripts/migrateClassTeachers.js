#!/usr/bin/env node

//Move classes off the one-teacher schema and onto the co-teacher list.
//
//A class used to store a single `teacher`. Class management now carries a
//`teachers` array (one per co-teacher), but a document written before that
//change still holds only the old field -- so the class card reads
//"Unassigned" and the edit dialog shows no one ticked.
//
//One-time repair, for every class whose `teachers` list is empty and that
//still carries the legacy field:
//
//  1. `teacher` is copied into `teachers` as a one-element list.
//  2. the legacy `teacher` field is unset, because the schema no longer
//     defines it and leaving it behind would keep every later check
//     guessing which of the two is authoritative.
//
//Anyone updating a class through the app does the same rewrite (the edit
//dialog sends the ticked team, and Mongoose strips what is no longer in
//the schema on save) -- this just settles the remaining documents in bulk.
//
//It is safe to run more than once: a class without the legacy field, or
//one that already has a `teachers` list, is left alone.
//
//Usage:
//   node scripts/migrateClassTeachers.js [--dry-run]
//
//Uses the same server/.env as the app.

const dotenv = require('dotenv');

dotenv.config();

const mongoose = require('mongoose');

const ClassModel = require('../features/users/models/Class');

const DRY_RUN = process.argv.includes('--dry-run');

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

//True when the document predates the co-teacher list: nothing stored under
//`teachers` so far, but a single teacher to carry over.
function needsMigration(classDoc) {
    return (
        Array.isArray(classDoc.teachers) === false &&
        classDoc.teacher !== undefined &&
        classDoc.teacher !== null
    );
}

async function migrate() {
    await mongoose.connect(databaseUrl());

    console.log('DB connection successful');

    //The legacy `teacher` field is not in the schema any more, so the raw
    //collection is read to see which documents still carry it.
    const rawClasses = await ClassModel.collection.find({}).toArray();

    let moved = 0;
    let skipped = 0;

    for (const classDoc of rawClasses) {
        if (!needsMigration(classDoc)) {
            skipped++;
            continue;
        }

        if (DRY_RUN) {
            moved++;

            console.log(
                `  would move "${classDoc.name}" ` +
                    `(Grade ${classDoc.grade}) from its single ` +
                    `teacher to the teacher list`
            );

            continue;
        }

        try {
            await ClassModel.collection.updateOne(
                { _id: classDoc._id },
                {
                    $set: { teachers: [classDoc.teacher] },
                    $unset: { teacher: '' }
                }
            );

            moved++;

            console.log(
                `  moved "${classDoc.name}" (Grade ${classDoc.grade}) ` +
                    `to the teacher list`
            );
        } catch (error) {
            console.error(
                `  failed to migrate class ${classDoc.name}: ` +
                    error.message
            );
        }
    }

    console.log(
        `Classes: ${moved} ${
            DRY_RUN ? 'to update' : 'updated'
        }, ${skipped} already in the new shape.`
    );

    if (DRY_RUN) {
        console.log('Dry run: nothing was written.');
    }

    await mongoose.disconnect();
}

migrate()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error('Class teacher migration failed:', error);

        process.exit(1);
    });
