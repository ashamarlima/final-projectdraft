//Read a lesson's text the first time the AI needs it.
//
//A file is normally read once at upload (see createMaterial), which is what
//the assistant, flashcards and quiz then work from. Two kinds of row still
//arrive with no text: one uploaded before that read existed, and a photo or
//scan whose read failed at the time -- the provider answers a burst of
//traffic with a 503, and a burst outlasts an upload. Without this, those
//lessons show "this PDF is scanned or image-only" forever, and a teacher's
//course upload can look broken next to a library PDF that reads fine.
//
//So the read happens here instead, on the first request that needs it:
//
//  * a text-layer PDF is parsed locally, which costs nothing;
//  * a photo, or a scan with no text layer, is read by the model from the
//    stored page itself. That is the one paid call, and the timestamp it
//    writes keeps it to once per file.
//
//A read that genuinely finds no text is stamped too: an image-only page is
//not going to gain a text layer, so asking the model again would only spend
//the same call for the same answer. A read that *fails* is deliberately
//left unstamped, so the next visit tries again.

const {
    getStorageDriver,
    readObjectBuffer
} = require('../../shared/storage');

const { extractPdfText } = require('../../shared/pdf');

const ai = require('../../shared/ai');

//the same ceiling the upload path applies, for the same reason
const MAX_LESSON_TEXT = 200000;

function storedText(material) {
    return String(material?.extractedText || '').trim();
}

//The lesson's text, reading it from the stored file when it has never been
//read. Always resolves -- an unreadable file answers with '' rather than
//throwing, because a lesson without an assistant must still open.
async function ensureMaterialText(material) {
    if (!material) {
        return '';
    }

    const existing = storedText(material);

    if (existing) {
        return existing;
    }

    //already read and found empty: no point paying for the same answer
    if (material.textExtractedAt) {
        return '';
    }

    let text = '';

    try {
        const buffer = await readObjectBuffer(
            material.storageKey,
            getStorageDriver()
        );

        //a PDF is parsed for its own text layer first
        if (material.sourceKind !== 'image') {
            text = await extractPdfText(buffer);
        }

        //A photo has no text layer to parse, and a scan may have none
        //either, so the page itself is sent to the model in both cases.
        if (!String(text || '').trim()) {
            text = await ai.transcribeDocument({
                data: buffer.toString('base64'),
                mimeType: 'application/pdf'
            });
        }
    } catch (error) {
        //left unstamped on purpose, so a later visit is not locked out of a
        //file the provider was simply too busy to read this time
        console.warn(
            'Unable to read the lesson text on demand:',
            error.message
        );

        return '';
    }

    material.extractedText = String(text || '').slice(
        0,
        MAX_LESSON_TEXT
    );

    material.textExtractedAt = new Date();

    try {
        await material.save();
    } catch (error) {
        //the text is still usable for this request even if the write failed
        console.error(
            'Unable to store the lesson text:',
            error.message
        );
    }

    return storedText(material);
}

module.exports = { ensureMaterialText };
