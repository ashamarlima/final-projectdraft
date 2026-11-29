import { useState } from "react";
import { Video } from "lucide-react";

import { thumbnailCandidates } from "./youtubeThumbnail";

//The picture on a suggested-video card.
//
//It tries the sources in order -- the thumbnail the server sent first, then
//the still recovered from the video's own link -- and only falls back to
//the generic icon once every source has failed. That way a card shows the
//video's real frame both when YouTube omitted a thumbnail and when the
//stored URL has stopped resolving.
//
//The card that renders this is keyed by video id, so a different video
//remounts the component and the attempt counter starts over; no effect is
//needed to reset it.
function VideoThumbnail({ video }) {
    const candidates = thumbnailCandidates(video);

    const [attempt, setAttempt] = useState(0);

    const src = candidates[attempt];

    if (!src) {
        return (
            <div className="ai-video-fallback">
                <Video
                    size={28}
                    className="text-red-500"
                />
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={video?.title || "Recommended video"}
            loading="lazy"
            className="ai-video-img"
            onError={() =>
                setAttempt(
                    (current) => current + 1
                )
            }
        />
    );
}

export default VideoThumbnail;
