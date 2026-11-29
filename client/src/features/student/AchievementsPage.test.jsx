//Tests for the achievements badge wall.
//
//The stats endpoint is replaced with a spy, so these pin what the wall does
//with the account's real stats: the unlock count, the All/Unlocked/Locked
//filters, and the 100%-quiz rule.

import {
    beforeEach,
    describe,
    test,
    expect,
    vi
} from "vitest";

import {
    render,
    screen
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import { getAchievementStats } from "./achievementsAPI";

import AchievementsPage from "./AchievementsPage";

vi.mock("./achievementsAPI", () => ({
    getAchievementStats: vi.fn()
}));

//A mid-progress account: 13 of the 15 rules met (only HYDRATION HERO at 5
//of 7 days and GLOW UP at 1150 of 2500 xp stay locked).
const stats = {
    level: 12,
    xp: 1150,
    notesCount: 2,
    quizAttempts: 4,
    quizPerfect: true,
    lessonsQuizzed: 1,
    videosWatched: 3,
    watchSecondsTotal: 2400,
    aiMessages: 6,
    daysActive: 5
};

beforeEach(() => {
    vi.clearAllMocks();

    getAchievementStats.mockResolvedValue({ ...stats });
});

const renderPage = () => render(<AchievementsPage />);

//a badge's name appears twice per card (inside the tile and under it), so
//the presence queries go through the *All variants
const badge = (name) =>
    screen.queryAllByText(name);

describe("the achievements badge wall", () => {
    test("shows the hero and the real unlock count", async () => {
        renderPage();

        expect(
            screen.getByText("Huge flex.")
        ).toBeInTheDocument();

        expect(
            screen.getByText("YOUR BADGE WALL")
        ).toBeInTheDocument();

        //13 of 15 unlocked with the fixture stats
        expect(
            await screen.findByText("13", {
                selector: ".achv-wall-count"
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("/ 15 unlocked")
        ).toBeInTheDocument();

        //the closing nudge counts what is still locked
        expect(
            screen.getAllByText(/still locked/)
                .length
        ).toBeGreaterThan(0);
    });

    test("the filters narrow the wall by real unlock state", async () => {
        const user = userEvent.setup();

        renderPage();

        //"all" shows an unlocked and a locked badge alike
        expect(
            (await screen.findAllByText("THE GOAT"))
                .length
        ).toBeGreaterThan(0);

        expect(badge("HYDRATION HERO").length).toBeGreaterThan(0);

        //locked only: the unlocked GOAT disappears, the locked ones stay
        await user.click(
            screen.getByRole("tab", { name: "Locked" })
        );

        expect(badge("THE GOAT").length).toBe(0);

        expect(
            badge("HYDRATION HERO").length
        ).toBeGreaterThan(0);

        expect(badge("GLOW UP").length).toBeGreaterThan(0);

        //unlocked only: the reverse, and PERFECTIONIST is in because the
        //fixture stats contain a 100% quiz
        await user.click(
            screen.getByRole("tab", { name: "Unlocked" })
        );

        expect(badge("THE GOAT").length).toBeGreaterThan(0);

        expect(
            badge("PERFECTIONIST").length
        ).toBeGreaterThan(0);

        expect(badge("HYDRATION HERO").length).toBe(0);
    });

    test("a quiz below 100% keeps PERFECTIONIST locked", async () => {
        getAchievementStats.mockResolvedValue({
            ...stats,
            quizPerfect: false,
            level: 3,
            xp: 200
        });

        const user = userEvent.setup();

        const { container } = renderPage();

        await screen.findAllByText("ON FIRE");

        //level 3 and 200 xp lock MAIN CHARACTER, LEVEL UP and THE GOAT too,
        //so 9 of 15 stay unlocked
        expect(
            container.querySelector(".achv-wall-count")
                ?.textContent
        ).toContain("9");

        await user.click(
            screen.getByRole("tab", { name: "Locked" })
        );

        expect(
            badge("PERFECTIONIST").length
        ).toBeGreaterThan(0);

        expect(badge("LEVEL UP").length).toBeGreaterThan(0);
    });

    test("every card carries its requirement as a hover tooltip", async () => {
        getAchievementStats.mockResolvedValue({
            ...stats,
            level: 3,
            xp: 200
        });

        renderPage();

        await screen.findAllByText("ON FIRE");

        //one tooltip per badge in the "all" filter
        expect(
            screen.getAllByRole("tooltip")
        ).toHaveLength(15);

        //an unlocked badge's tooltip is the requirement alone
        expect(
            screen.getAllByText(
                "Be active on 3 different days"
            ).length
        ).toBeGreaterThan(0);

        //a locked counter badge also shows its real progress fraction
        expect(
            screen.getAllByText("Reach level 10").length
        ).toBeGreaterThan(0);

        expect(
            screen.getAllByText("3 / 10").length
        ).toBeGreaterThan(0);
    });
});
