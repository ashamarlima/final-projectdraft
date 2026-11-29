import { Link } from "react-router-dom";

import { Loader2, Trophy } from "lucide-react";

import useAchievements from "./useAchievements";

import BadgeTile from "./BadgeTile";

//The profile's achievements tab content: the account's current badges in a
//compact shelf -- the count and a progress bar up top, then every badge tile
//in a grid, locked ones dimmed. The badges resolve against the account's
//real stats (see useAchievements), shared with the badge wall. `seeAllTo`
//adds a link to the full wall when the page sits inside the student router.
export default function AchievementsSection({
    seeAllTo = null
}) {
    const {
        achievements: badges,
        loading,
        error
    } = useAchievements();

    const unlocked = badges.filter(
        (badge) => badge.unlocked
    );

    const fraction = badges.length
        ? unlocked.length / badges.length
        : 0;

    return (
        <section className="profile-class-section">

            <div className="profile-section-head">

                <div>

                    <h2 className="profile-section-title">
                        Achievements
                    </h2>

                    <p className="profile-section-sub">
                        Badges this account has
                        earned.
                    </p>

                </div>

                <span className="profile-class-count">
                    {unlocked.length} of{" "}
                    {badges.length} unlocked
                </span>

            </div>

            <div
                className="pach-progress"
                role="progressbar"
                aria-valuenow={unlocked.length}
                aria-valuemin={0}
                aria-valuemax={badges.length}
                aria-label="Achievements unlocked"
            >

                <div
                    className="pach-progress-fill"
                    style={{
                        width: `${fraction * 100}%`
                    }}
                />

            </div>

            {loading ? (
                <div
                    className="pach-loading"
                    role="status"
                >

                    <Loader2
                        size={22}
                        className="animate-spin"
                    />

                    <p>Loading your badges...</p>

                </div>
            ) : error ? (
                <p
                    role="alert"
                    className="py-4 text-center text-sm text-red-500"
                >
                    {error}
                </p>
            ) : (
                <div className="pach-grid">

                    {badges.map((badge) => (
                        <div
                            key={badge.id}
                            tabIndex={0}
                            className={`pach-cell ${
                                badge.unlocked
                                    ? ""
                                    : "pach-cell-locked"
                            }`}
                        >

                            {/* the requirement tooltip: revealed by
                                CSS on hover/focus */}
                            <span
                                className="pach-tip"
                                role="tooltip"
                            >
                                {badge.requirement}

                                {!badge.unlocked &&
                                    badge.target > 1 && (
                                        <em>
                                            {badge.progress}{" "}
                                            /{" "}
                                            {badge.target}
                                        </em>
                                    )}
                            </span>

                            <BadgeTile
                                achievement={badge}
                                size="sm"
                            />

                            <p className="pach-name">
                                {badge.title}
                            </p>

                        </div>
                    ))}

                </div>
            )}

            {seeAllTo && (
                <div className="pach-more">

                    <Link
                        to={seeAllTo}
                        className="pach-link"
                    >

                        <Trophy size={14} />
                        View the full badge wall
                    </Link>

                </div>
            )}

        </section>
    );
}
