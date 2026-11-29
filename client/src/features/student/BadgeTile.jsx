import { Lock } from "lucide-react";

//One badge tile: a gradient square carrying the badge's icon and its small
//caps label. A locked badge ignores its gradient and renders the dark locked
//tile with a padlock instead. `size="sm"` is the profile section's smaller
//tile; the wall uses the default large one.
export default function BadgeTile({
    achievement,
    size = "lg"
}) {
    const small = size === "sm";

    if (!achievement.unlocked) {
        return (
            <div
                className={`achv-tile achv-tile-locked ${
                    small ? "achv-tile-sm" : ""
                }`}
                aria-hidden="true"
            >
                <Lock size={small ? 18 : 30} />
            </div>
        );
    }

    const Icon = achievement.icon;

    return (
        <div
            className={`achv-tile achv-tile-${achievement.style} ${
                small ? "achv-tile-sm" : ""
            }`}
        >
            <Icon
                size={small ? 22 : 36}
                strokeWidth={1.8}
            />

            <span className="achv-tile-label">
                {achievement.tile}
            </span>
        </div>
    );
}
