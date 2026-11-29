#!/usr/bin/env node

//Move the subject collection from a globally unique name to a per-owner
//name.
//
//A subject used to be unique by name across the whole school. Teacher
//courses reuse the same Subject records, and a teacher's own "Mathematics"
//has to sit beside the school's general "Mathematics" (and beside another
//teacher's). The model now declares a compound unique index on
//{ name, teacher }; this script drops the old { name: 1 } index and builds
//the new one.
//
//`syncIndexes()` is what drops an index the schema no longer declares, so
//running it twice is safe.
//
//Usage:
//   node scripts/syncSubjectIndexes.js
//
//Uses the same server/.env as the app.

const dotenv = require('dotenv');

dotenv.config();

const mongoose = require('mongoose');

const Subject = require('../features/subjects/models/Subject');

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

async function sync() {
    await mongoose.connect(databaseUrl());

    console.log('DB connection successful');

    const dropped = await Subject.syncIndexes();

    console.log(
        `Subject indexes synced. Dropped: ${
            dropped.length ? dropped.join(', ') : 'none'
        }`
    );

    await mongoose.disconnect();
}

sync()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error('Subject index sync failed:', error);

        process.exit(1);
    });
