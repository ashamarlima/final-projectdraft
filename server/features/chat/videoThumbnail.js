//The picture shown for a suggested YouTube video.
//
//A card should show the video's real picture, not a placeholder. The
//YouTube search response usually carries a thumbnail, but it is not
//guaranteed to: a result can come back with an empty `thumbnails` object,
//and the "default" size is a tiny 120px still. Either way the real image is
//still reachable straight from the video's own id, because YouTube serves a
//still for every video at a predictable address. That is the same 16:9
//still the watch page shows, so it is a genuine frame of the video rather
//than a generic icon.
//
//The caller's own thumbnail wins when it is present, so a deployment that
//wants a different size (or a different provider entirely) is not
//overridden.
const YOUTUBE_STILL_BASE = 'https://i.ytimg.com/vi';

function youtubeStillUrl(videoId) {
    if (!videoId) {
        return '';
    }

    return `${YOUTUBE_STILL_BASE}/${encodeURIComponent(
        String(videoId)
    )}/hqdefault.jpg`;
}

//`thumbnails` is the `snippet.thumbnails` object from the YouTube response.
//Medium first (a 320px-wide 16:9 still), then the smaller default, then the
//still built from the id.
function thumbnailFor(thumbnails, videoId) {
    return (
        thumbnails?.medium?.url ||
        thumbnails?.default?.url ||
        youtubeStillUrl(videoId)
    );
}

module.exports = {
    thumbnailFor,
    youtubeStillUrl
};
