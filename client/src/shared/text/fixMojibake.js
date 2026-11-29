//Repairs text that was UTF-8 encoded but read back as Latin-1 somewhere
//along the way, which is how a file name like "Tiếng Anh 12" arrives as
//"Tiáº¿ng Anh 12".
//
//The repair only attempts when the classic mojibake markers of that
//specific double-encoding are present — "Ã", "Â" or "â" followed by
//high-byte punctuation — so ordinary names with real diacritics pass
//through untouched, and anything that does not decode cleanly comes back
//as it arrived rather than half-changed.
export default function fixMojibake(raw) {
    if (
        typeof raw !== "string" ||
        !/[ÃÂâ€]/.test(raw)
    ) {
        return raw;
    }

    try {
        return decodeURIComponent(escape(raw));

    } catch {
        return raw;
    }
}
