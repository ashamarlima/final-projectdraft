//MongoDB GridFS storage driver.
//
//Objects are kept in the same database as everything else: the bytes live
//in GridFS (the fs.files / fs.chunks collections), while the lesson row
//keeps only the key. There is no second service to configure, no bucket
//policy to maintain, and a backup of the database is a backup of the
//lessons.
//
//Reads are handed to the browser as short-lived signed urls to our own
///file endpoint, exactly like the local driver, so the app has one file
//route whichever driver stores the object. The signature is the
//credential (see signUrl.js).
//
//Configuration:
//   STORAGE_MONGO_BUCKET   gridfs bucket name, default 'lesson-materials'

const mongoose = require('mongoose');

const { createSignature } = require('./signUrl');

const DEFAULT_BUCKET = 'lesson-materials';

//the same route the local driver signs; materials.file looks the key up
//in the lesson collection before serving it, so a signed url cannot read
//an arbitrary object
const SIGNED_URL_PATH = '/api/v1/materials/file';

const DEFAULT_EXPIRES_IN = 600;

function bucketName() {
    return (
        process.env.STORAGE_MONGO_BUCKET ||
        DEFAULT_BUCKET
    );
}

//The bucket is built on first use rather than when this module is loaded,
//so requiring the driver is not the same as having a live database (the
//storage tests exercise the signed-url half without one).
let cachedBucket = null;

function bucket() {
    if (cachedBucket) {
        return cachedBucket;
    }

    const db = mongoose.connection?.db;

    if (!db) {
        const error = new Error(
            'The mongodb storage driver needs an active database connection'
        );

        error.status = 500;

        throw error;
    }

    cachedBucket = new mongoose.mongo.GridFSBucket(
        db,
        { bucketName: bucketName() }
    );

    return cachedBucket;
}

//store an object under `key`. The key is the GridFS file's _id, so a
//download needs no lookup beyond the id the lesson row already holds.
async function putObject({ key, body, contentType }) {
    const filesBucket = bucket();

    await new Promise((resolve, reject) => {
        const upload =
            filesBucket.openUploadStreamWithId(
                key,
                key,
                {
                    contentType:
                        contentType ||
                        'application/octet-stream'
                }
            );

        //finish fires once the file document and every chunk are written,
        //so a resolved put is a complete object
        upload.once('finish', resolve);
        upload.once('error', reject);

        upload.end(body);
    });

    return {
        key,
        sizeBytes: body.length,
        contentType
    };
}

async function deleteObject({ key }) {
    try {
        await bucket().delete(key);
    } catch (error) {
        //deleting an already-missing object is not a failure: that keeps
        //delete idempotent, which the material controller relies on
        if (
            /file not found|not found/i.test(
                String(error?.message)
            )
        ) {
            return;
        }

        throw error;
    }
}

async function createReadStream({ key }) {
    const filesBucket = bucket();

    //GridFS streams do not carry a length, so the file document is read
    //for it; the size is what the caller sets as Content-Length
    const file = await filesBucket
        .find({ _id: key })
        .next();

    if (!file) {
        const error = new Error(
            'That file was not found in storage'
        );

        error.status = 404;

        throw error;
    }

    return {
        stream: filesBucket.openDownloadStream(key),
        sizeBytes: file.length
    };
}

async function createViewUrl({
    key,
    expiresIn = DEFAULT_EXPIRES_IN
}) {
    const expires =
        Math.floor(Date.now() / 1000) + expiresIn;

    const query = new URLSearchParams({
        key,
        expires: String(expires),
        signature: createSignature(key, expires)
    });

    const base = (
        process.env.PUBLIC_API_URL || ''
    ).replace(/\/$/, '');

    return {
        url: `${base}${SIGNED_URL_PATH}?${query}`,
        expiresIn,
        provider: 'mongodb'
    };
}

function create() {
    return {
        provider: 'mongodb',

        //the metadata row records which GridFS bucket holds the object
        get bucket() {
            return bucketName();
        },

        putObject,
        deleteObject,
        createReadStream,
        createViewUrl
    };
}

module.exports = { create };
