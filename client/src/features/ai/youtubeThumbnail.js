//The picture a suggested-video card should show.
//
//The API attaches a thumbnail when it has one, but the value can be empty
//(a search result with no `thumbnails`) or stale, so the card also needs a
//way to reach the video's real picture from the video itself. Every
//YouTube video has a still at a predictable address built from its id, and
//that id is inside the link the suggestion already carries -- so the real
//image can always be recovered from the link, without another API call.

const YOUTUBE_STILL_BASE = "https://i.ytimg.com/vi";

//The id out of any of the YouTube link shapes the app may be handed:
//watch?v=..., youtu.be/..., /embed/..., /shorts/.... An unrecognised link
//yields "", which the caller reads as "no still to build".
export function videoIdFromUrl(url) {
  if (!url) {
    return "";
  }

  try {
    const parsed = new URL(url);

    const host = parsed.hostname
      .toLowerCase()
      .replace(/^www\./, "");

    if (host === "youtu.be") {
      return parsed.pathname.split("/")[1] || "";
    }

    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      const fromQuery = parsed.searchParams.get("v");

      if (fromQuery) {
        return fromQuery;
      }

      const [marker, id] = parsed.pathname
        .split("/")
        .filter(Boolean);

      if (
        id &&
        ["embed", "v", "shorts", "live"].includes(marker)
      ) {
        return id;
      }
    }
  } catch {
    //not a url at all: fall through to the empty id
  }

  return "";
}

//The still URL for a video id, or "" when there is no id to build it from.
export function youtubeStillUrl(videoId) {
  if (!videoId) {
    return "";
  }

  return `${YOUTUBE_STILL_BASE}/${encodeURIComponent(
    videoId
  )}/hqdefault.jpg`;
}

//The image sources to try for one suggestion, best first and without
//duplicates: the URL the server sent, then the still recovered from the
//video's own id (given directly, or parsed out of its link).
export function thumbnailCandidates(video) {
  const videoId =
    video?.videoId || videoIdFromUrl(video?.url);

  return [video?.thumbnail, youtubeStillUrl(videoId)]
    .filter(Boolean)
    .filter((src, index, list) => list.indexOf(src) === index);
}
