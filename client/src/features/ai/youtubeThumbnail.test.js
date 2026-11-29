//Tests for the suggested-video thumbnail helper.
//
//Pure functions, so they are called directly: no server and no browser.

import {
    describe,
    test,
    expect
} from "vitest";

import {
    thumbnailCandidates,
    videoIdFromUrl,
    youtubeStillUrl
} from "./youtubeThumbnail";

describe("videoIdFromUrl", () => {
    test("reads the id out of a watch link", () => {
        expect(
            videoIdFromUrl(
                "https://www.youtube.com/watch?v=abc123"
            )
        ).toBe("abc123");
    });

    test("reads the id out of a short link", () => {
        expect(
            videoIdFromUrl("https://youtu.be/xyz789")
        ).toBe("xyz789");
    });

    test("reads the id out of an embed or shorts link", () => {
        expect(
            videoIdFromUrl(
                "https://www.youtube.com/embed/emb456"
            )
        ).toBe("emb456");

        expect(
            videoIdFromUrl(
                "https://www.youtube.com/shorts/short789"
            )
        ).toBe("short789");
    });

    test("ignores a query parameter that is not v", () => {
        expect(
            videoIdFromUrl(
                "https://www.youtube.com/watch?list=PL1"
            )
        ).toBe("");
    });

    test("returns nothing for another site or a non-url", () => {
        expect(
            videoIdFromUrl("https://example.com/watch?v=abc")
        ).toBe("");

        expect(videoIdFromUrl("not a url")).toBe("");
        expect(videoIdFromUrl("")).toBe("");
        expect(videoIdFromUrl(undefined)).toBe("");
    });
});

describe("youtubeStillUrl", () => {
    test("builds the predictable still address", () => {
        expect(youtubeStillUrl("abc123")).toBe(
            "https://i.ytimg.com/vi/abc123/hqdefault.jpg"
        );
    });

    test("is blank without an id", () => {
        expect(youtubeStillUrl("")).toBe("");
    });
});

describe("thumbnailCandidates", () => {
    test("tries the server thumbnail first, then the still", () => {
        expect(
            thumbnailCandidates({
                videoId: "abc123",
                thumbnail: "https://img.example.com/1.jpg"
            })
        ).toEqual([
            "https://img.example.com/1.jpg",
            "https://i.ytimg.com/vi/abc123/hqdefault.jpg"
        ]);
    });

    test("recovers the still from the link when no thumbnail was sent", () => {
        expect(
            thumbnailCandidates({
                url: "https://www.youtube.com/watch?v=abc123"
            })
        ).toEqual([
            "https://i.ytimg.com/vi/abc123/hqdefault.jpg"
        ]);
    });

    test("does not repeat the same source twice", () => {
        const still =
            "https://i.ytimg.com/vi/abc123/hqdefault.jpg";

        expect(
            thumbnailCandidates({
                videoId: "abc123",
                thumbnail: still
            })
        ).toEqual([still]);
    });

    test("has nothing to show without a thumbnail or an id", () => {
        expect(
            thumbnailCandidates({
                url: "https://example.com/nope"
            })
        ).toEqual([]);
    });
});
