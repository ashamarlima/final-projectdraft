//Tests for the student's teacher-course page.
//
//The API module is replaced with spies, so these follow what the page asks
//the server for and what it renders back, without a server or a browser.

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
    waitFor
} from "@testing-library/react";

import { MemoryRouter } from "react-router-dom";

import userEvent from "@testing-library/user-event";

import {
    enrollInSubject,
    getCourseCatalogue
} from "../subjects/subjectsAPI";

import BrowseCoursesPage from "./BrowseCoursesPage";

vi.mock("../subjects/subjectsAPI", () => ({
    getCourseCatalogue: vi.fn(),
    enrollInSubject: vi.fn()
}));

const student = {
    _id: "s-1",
    name: "Sam Student"
};

const course = (overrides = {}) => ({
    _id: "c-1",
    name: "Mathematics",
    teacher: {
        _id: "t-1",
        name: "Tina Teacher",
        email: "tina@example.com",
        phone: "0901234567"
    },
    term1: { description: "Algebra" },
    term2: { description: "Geometry" },
    enrollmentCount: 2,
    myEnrollment: null,
    ...overrides
});

const renderPage = () =>
    render(
        <MemoryRouter>
            <BrowseCoursesPage student={student} />
        </MemoryRouter>
    );

beforeEach(() => {
    vi.clearAllMocks();

    getCourseCatalogue.mockResolvedValue([]);
    enrollInSubject.mockResolvedValue({
        status: "pending"
    });
});

describe("the teacher course list", () => {
    test("shows the course and the teacher who posted it", async () => {
        getCourseCatalogue.mockResolvedValue([
            course()
        ]);

        renderPage();

        expect(
            await screen.findByText("Mathematics")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Tina Teacher")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Algebra")
        ).toBeInTheDocument();
    });

    test("registers the student and shows the request waiting", async () => {
        const user = userEvent.setup();

        getCourseCatalogue.mockResolvedValue([
            course()
        ]);

        renderPage();

        await screen.findByText("Mathematics");

        await user.click(
            screen.getByRole("button", {
                name: "Register"
            })
        );

        await waitFor(() =>
            expect(enrollInSubject).toHaveBeenCalledWith(
                "c-1"
            )
        );

        expect(
            await screen.findByRole("status")
        ).toHaveTextContent(
            "Registration sent to Tina Teacher"
        );

        expect(
            screen.getByRole("button", {
                name: "Request sent"
            })
        ).toBeDisabled();
    });

    test("an approved course offers no register button", async () => {
        getCourseCatalogue.mockResolvedValue([
            course({ myEnrollment: "approved" })
        ]);

        renderPage();

        await screen.findByText("Mathematics");

        expect(
            screen.queryByRole("button", {
                name: "Register"
            })
        ).not.toBeInTheDocument();
    });

    test("a denied student can ask again", async () => {
        const user = userEvent.setup();

        getCourseCatalogue.mockResolvedValue([
            course({ myEnrollment: "denied" })
        ]);

        renderPage();

        await screen.findByText("Mathematics");

        await user.click(
            screen.getByRole("button", {
                name: "Ask again"
            })
        );

        await waitFor(() =>
            expect(enrollInSubject).toHaveBeenCalledWith(
                "c-1"
            )
        );
    });
});
