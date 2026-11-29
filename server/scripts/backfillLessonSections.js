#!/usr/bin/env node

//Scan existing lesson PDFs for their sections and questions.
//
//A new upload is scanned in the background automatically, and a legacy PDF
//is scanned the first time a student opens its lesson. This script does the
//same work in bulk, which is useful after enabling the feature on a large
//library (or after changing the extraction prompt).
//
//The scan is idempotent: it only touches lessons with readable text, skips
//ones already marked ready unless --force is passed, and replaces a
//lesson's rows only after a successful scan.
//
//Usage:
//   node scripts/backfillLessonSections.js
//   node scripts/backfillLessonSections.js --force
//   node scripts/backfillLessonSections.js --limit=20
//
//Uses the same server/.env as the app, because the PDFs are fetched back
//through the configured storage driver and read with the same AI helpers.

const dotenv = require('dotenv');

dotenv.config();

const mongoose = require('mongoose');

const LessonMaterial = require('../features/materials/models/LessonMaterial');

const {
    extractSectionsForMaterial
} = require('../features/materials/sectionExtraction');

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

function readOption(name) {
    const prefix = `--${name}=`;

    const match = process.argv.find((argument) =>
        argument.startsWith(prefix)
    );

    return match ? match.slice(prefix.length) : null;
}

async function backfill() {
    await mongoose.connect(databaseUrl());

    console.log('DB connection successful');

    const force = process.argv.includes('--force');

    const requestedLimit = Number(readOption('limit'));

    const limit =
        Number.isInteger(requestedLimit) && requestedLimit > 0
            ? requestedLimit
            : 0;

    const filter = {
        extractedText: { $ne: '' }
    };

    if (!force) {
        filter.sectionsStatus = { $ne: 'ready' };
    }

    let query = LessonMaterial.find(filter)
        .select('_id title sectionsStatus')
        .sort({ createdAt: 1 });

    if (limit > 0) {
        query = query.limit(limit);
    }

    const materials = await query;

    console.log(
        `${materials.length} lesson(s) to scan${
            force ? ' (forced)' : ''
        }`
    );

    let scanned = 0;
    let failed = 0;

    for (const material of materials) {
        const label = `${material.title || material._id} [${material._id}]`;

        try {
            const sections = await extractSectionsForMaterial(
                material._id
            );

            scanned += 1;

            console.log(
                `  ${label}: ${sections.length} item(s)`
            );
        } catch (error) {
            failed += 1;

            console.error(
                `  ${label}: failed -- ${error.message}`
            );
        }
    }

    console.log(
        `Done. Scanned ${scanned}, failed ${failed}.`
    );

    await mongoose.disconnect();
}

backfill().catch(async (error) => {
    console.error('Lesson section backfill error:', error);

    await mongoose.disconnect().catch(() => {});

    process.exit(1);
});
