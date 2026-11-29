//Tests for a teacher's teaching page.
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

import userEvent from "@testing-library/user-event";

import {
    createSubject,
    decideEnrollment,
    deleteSubject,
    getTeachingSubjects,
    updateSubject
} from "./subjectsAPI";

import TeachingPage from "./TeachingPage";

vi.mock("./subjectsAPI", () => ({
    getTeachingSubjects: vi.fn(),
    createSubject: vi.fn(),
    updateSubject: vi.fn(),
    deleteSubject: vi.fn(),
    decideEnrollment: vi.fn()
}));

const teacher = {
    _id: "t-1",
    name: "Tina Teacher",
    email: "tina@example.com",
    phone: "0901234567",
    role: "teacher"
};

const course = (overrides = {}) => ({
    _id: "c-1",
    name: "Mathematics",
    teacher: "t-1",
    term1: { description: "Algebra" },
    term2: { description: "Geometry" },
    enrollments: [
        {
            student: {
                _id: "s-1",
                name: "Sam Student",
                email: "sam@example.com"
            },
            status: "pending"
        }
    ],
    ...overrides
});

const renderPage = (props = {}) =>
    render(
        <TeachingPage
            teacher={teacher}
            onOpenProfile={vi.fn()}
            {...props}
        />
    );

beforeEach(() => {
    vi.clearAllMocks();

    getTeachingSubjects.mockResolvedValue([]);
    createSubject.mockResolvedValue(course());
    updateSubject.mockResolvedValue(course());
    deleteSubject.mockResolvedValue(undefined);
    decideEnrollment.mockResolvedValue({
        status: "approved"
    });
});

describe("the teaching page", () => {
    test("shows the teacher's info and their courses", async () => {
        getTeachingSubjects.mockResolvedValue([
            course()
        ]);

        renderPage();

        expect(
            await screen.findByText("Mathematics")
        ).toBeInTheDocument();

        expect(
            screen.getByText("tina@example.com")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Algebra")
        ).toBeInTheDocument();
    });

    test("hands profile edits to the profile page", async () => {
        const user = userEvent.setup();
        const onOpenProfile = vi.fn();

        renderPage({ onOpenProfile });

        await user.click(
            screen.getByRole("button", {
                name: "Edit my info"
            })
        );

        expect(onOpenProfile).toHaveBeenCalledTimes(1);
    });

    test("posts a subject through the shared dialog", async () => {
        const user = userEvent.setup();

        renderPage();

        await user.click(
            screen.getByRole("button", {
                name: "Post a subject"
            })
        );

        const dialog = screen.getByRole("dialog", {
            name: "Add subject"
        });

        await user.type(
            dialog.querySelector('input[name="name"]'),
            "Physics"
        );

        await user.type(
            dialog.querySelector(
                'textarea[name="term1Description"]'
            ),
            "Motion"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Add subject"
            })
        );

        await waitFor(() =>
            expect(createSubject).toHaveBeenCalledTimes(1)
        );

        expect(createSubject).toHaveBeenCalledWith({
            name: "Physics",
            term1: { description: "Motion" },
            term2: { description: "" }
        });
    });

    test("approves a waiting student", async () => {
        const user = userEvent.setup();

        getTeachingSubjects.mockResolvedValue([
            course()
        ]);

        renderPage();

        //the queue lives behind the requests bell now
        await user.click(
            await screen.findByRole("button", {
                name: /Registration requests/
            })
        );

        expect(
            await screen.findByText("Sam Student")
        ).toBeInTheDocument();

        await user.click(
            screen.getByRole("button", {
                name: "Accept"
            })
        );

        await waitFor(() =>
            expect(decideEnrollment).toHaveBeenCalledWith(
                "c-1",
                "s-1",
                "approved"
            )
        );

        expect(getTeachingSubjects).toHaveBeenCalledTimes(2);
    });

    test("denies a waiting student", async () => {
        const user = userEvent.setup();

        getTeachingSubjects.mockResolvedValue([
            course()
        ]);

        decideEnrollment.mockResolvedValue({
            status: "denied"
        });

        renderPage();

        await user.click(
            await screen.findByRole("button", {
                name: /Registration requests/
            })
        );

        expect(
            await screen.findByText("Sam Student")
        ).toBeInTheDocument();

        await user.click(
            screen.getByRole("button", {
                name: "Deny"
            })
        );

        await waitFor(() =>
            expect(decideEnrollment).toHaveBeenCalledWith(
                "c-1",
                "s-1",
                "denied"
            )
        );
    });
});
