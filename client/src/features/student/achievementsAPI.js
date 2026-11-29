//Achievement stats API.
//
//One request per account per session: the badge wall, the profile section
//and the member detail popup all read stats, so each account's first
//request is shared with every later caller. A failure clears that account's
//cache entry so a retry is possible.

import apiClient from "../../shared/api/apiClient";

const cache = new Map();

//The stats for one account. An empty id means the signed-in account itself;
//any other id is a member the profile popup is showing (the server reads
//their records with ?user=<id>).
export const getAchievementStatsFor = (userId = "") => {
    const key = String(userId || "");

    if (!cache.has(key)) {
        const promise = apiClient
            .get(
                "/achievements",
                key ? { params: { user: key } } : {}
            )
            .then(({ data }) => data.stats || {})
            .catch((error) => {
                cache.delete(key);

                throw error;
            });

        cache.set(key, promise);
    }

    return cache.get(key);
};

//the signed-in account's own stats (the wall and the profile section)
export const getAchievementStats = () =>
    getAchievementStatsFor("");
