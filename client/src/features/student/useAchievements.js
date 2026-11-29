import {
    useEffect,
    useState
} from "react";

import { getAchievementStats } from "./achievementsAPI";

import { achievementsFor } from "./achievements";

//Fetches the account's real stats once (see achievementsAPI.js) and resolves
//the badge catalogue against them, so the wall and the profile section show
//the same current state. While the request is in flight the catalogue
//evaluates against empty stats, and the pages show their own loading state.
export default function useAchievements() {
    const [state, setState] = useState({
        achievements: achievementsFor(null),
        stats: null,
        loading: true,
        error: ""
    });

    useEffect(() => {
        let cancelled = false;

        //deferred so the effect body performs no synchronous state update
        const timeoutId = setTimeout(() => {
            getAchievementStats()
                .then((stats) => {
                    if (cancelled) {
                        return;
                    }

                    setState({
                        achievements: achievementsFor(stats),
                        stats,
                        loading: false,
                        error: ""
                    });
                })
                .catch((requestError) => {
                    if (cancelled) {
                        return;
                    }

                    setState({
                        achievements: achievementsFor(null),
                        stats: null,
                        loading: false,
                        error:
                            requestError.message ||
                            "Unable to load your achievements"
                    });
                });
        }, 0);

        return () => {
            cancelled = true;

            clearTimeout(timeoutId);
        };
    }, []);

    return state;
}
