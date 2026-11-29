//Tests for the student leaderboard page.
//
//The API module is replaced with spies (the rest of it stays real), so
//these pin the podium layout -- 2/1/3 order, name, XP, level, avatar
//fallback -- and that clicking an entry opens the full profile popup.

import {
    beforeEach,
    describe,
    test,
    expect,
    vi
} from "vitest";

import {
    render,
    screen,
    within
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import {
    getLeaderboard,
    getPublicProfile
} from "../users/userAPI";

import LeaderboardPage from "./LeaderboardPage";

vi.mock("../users/userAPI", async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        getLeaderboard: vi.fn(),
        getPublicProfile: vi.fn()
    };
});

const student = { _id: "u3", classroom: "12" };

const entries = [
    {
        _id: "u1",
        name: "DamariX20",
        classroom: "12",
        avatar: "",
        xp: 3200,
        level: 33,
        rank: 1
    },
    {
        _id: "u2",
        name: "Alfred90",
        classroom: "12",
        avatar: "",
        xp: 3050,
        level: 31,
        rank: 2
    },
    {
        _id: "u3",
        name: "Helen54",
        classroom: "12",
        avatar: "",
        xp: 2050,
        level: 21,
        rank: 3,
        isCurrentUser: true
    },
    {
        _id: "u4",
        name: "Mina Park",
        classroom: "12",
        avatar: "",
        xp: 1200,
        level: 12,
        rank: 4
    },
    {
        _id: "u5",
        name: "Jon Lee",
        classroom: "12",
        avatar: "",
        xp: 800,
        level: 8,
        rank: 5
    }
];

beforeEach(() => {
    vi.clearAllMocks();

    getLeaderboard.mockResolvedValue(entries);

    getPublicProfile.mockResolvedValue({
        _id: "u1",
        name: "DamariX20",
        email: "damari@example.com",
        phone: "0901234567",
        role: "student",
        classroom: "12",
        avatar: "",
        cover: "",
        createdAt: "2026-01-01T00:00:00.000Z",
        events: [],
        courses: []
    });
});

const renderPage = () =>
    render(<LeaderboardPage student={student} />);

describe("the leaderboard podium", () => {
    test("renders 2-1-3 with name, xp, level and avatar fallback", async () => {
        const { container } = renderPage();

        expect(
            await screen.findByText("DamariX20")
        ).toBeInTheDocument();

        //podium blocks in display order: #2 left, #1 center, #3 right
        const numbers = [
            ...container.querySelectorAll(".lb-block-num")
        ].map((node) => node.textContent);

        expect(numbers).toEqual(["2", "1", "3"]);

        //every entry shows its level chip, not just the winner
        expect(screen.getByText("Lv 33")).toBeInTheDocument();
        expect(screen.getByText("Lv 31")).toBeInTheDocument();
        expect(screen.getByText("Lv 21")).toBeInTheDocument();
        expect(screen.getByText("Lv 12")).toBeInTheDocument();
        expect(screen.getByText("Lv 8")).toBeInTheDocument();

        //xp values render next to the coin icon
        expect(screen.getByText("3,200")).toBeInTheDocument();
        expect(screen.getByText("800")).toBeInTheDocument();

        //no avatar -> initials fallback ("Mina Park" -> "MP")
        expect(screen.getByText("MP")).toBeInTheDocument();

        //ranks 4+ sit in the rest-of-the-grade panel
        expect(screen.getByText("Mina Park")).toBeInTheDocument();
        expect(screen.getByText("Jon Lee")).toBeInTheDocument();

        //the current user is marked and named in the hero insight
        expect(
            screen.getByText(/You are #3/)
        ).toBeInTheDocument();

        //Helen54 (rank 3) is the current user and sits on the podium
        expect(
            container.querySelectorAll(".lb-current").length
        ).toBe(1);
    });

    test("clicking an entry opens the full profile popup", async () => {
        const user = userEvent.setup();

        renderPage();

        await screen.findByText("DamariX20");

        await user.click(
            screen.getByRole("button", {
                name: "View DamariX20's profile"
            })
        );

        expect(getPublicProfile).toHaveBeenCalledWith("u1");

        const dialog = await screen.findByRole("dialog", {
            name: "DamariX20 details"
        });

        //the popup shows the fetched profile plus the leaderboard facts;
        //XP also appears in the stats row, so allow both renderings
        expect(
            within(dialog).getAllByText("XP").length
        ).toBeGreaterThan(0);

        expect(
            within(dialog).getAllByText("3,200").length
        ).toBeGreaterThan(0);

        expect(
            within(dialog).getByText("Rank")
        ).toBeInTheDocument();
    });
});
