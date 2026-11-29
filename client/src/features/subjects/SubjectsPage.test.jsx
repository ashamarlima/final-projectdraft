//Tests for the admin subject catalogue page.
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
    deleteSubject,
    getSubjects,
    updateSubject
} from "./subjectsAPI";

import SubjectsPage from "./SubjectsPage";

//hoisted above the imports by vitest, so the module above is the mock
vi.mock("./subjectsAPI", () => ({
    getSubjects: vi.fn(),
    createSubject: vi.fn(),
    updateSubject: vi.fn(),
    deleteSubject: vi.fn()
}));

//a stored subject as the API returns it: a name and a course description
//per term. No score, because a mark belongs to a student, not to the
//subject.
const subject = (overrides = {}) => ({
    _id: "s-1",
    name: "Mathematics",
    term1: {
        description: "Algebra and number"
    },
    term2: {
        description: "Geometry and statistics"
    },
    ...overrides
});

const renderCatalogue = ({ canManage = true } = {}) =>
    render(<SubjectsPage canManage={canManage} />);

//the list arrives from an effect, so it is awaited through the row it
//renders rather than through a state that is set twice
const findName = (name) => screen.findByText(name);

const openAddDialog = async (user) => {
    await user.click(
        await screen.findByRole("button", {
            name: "Add Subject"
        })
    );

    return screen.getByRole("dialog", {
        name: "Add subject"
    });
};

beforeEach(() => {
    vi.clearAllMocks();

    getSubjects.mockResolvedValue([]);
    createSubject.mockResolvedValue(subject());
    updateSubject.mockResolvedValue(subject());
    deleteSubject.mockResolvedValue(undefined);
});

describe("the catalogue listing", () => {
    test("shows each subject's term descriptions", async () => {
        getSubjects.mockResolvedValue([subject()]);

        renderCatalogue();

        expect(
            await findName("Mathematics")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Algebra and number")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Geometry and statistics")
        ).toBeInTheDocument();
    });

    test("a subject with nothing written says so", async () => {
        getSubjects.mockResolvedValue([
            subject({
                name: "Science",
                term1: { description: "" },
                term2: { description: "" }
            })
        ]);

        renderCatalogue();

        expect(
            await findName("Science")
        ).toBeInTheDocument();

        expect(
            screen.getAllByText("No description").length
        ).toBe(2);
    });

    test("a teacher gets no admin actions", async () => {
        getSubjects.mockResolvedValue([subject()]);

        renderCatalogue({ canManage: false });

        await findName("Mathematics");

        expect(
            screen.queryByRole("button", {
                name: "Add Subject"
            })
        ).not.toBeInTheDocument();

        expect(
            screen.queryByLabelText("Edit Mathematics")
        ).not.toBeInTheDocument();

        expect(
            screen.queryByLabelText("Delete Mathematics")
        ).not.toBeInTheDocument();
    });

    test("reports a load failure in the page", async () => {
        getSubjects.mockRejectedValue(
            new Error("Unable to load the subjects")
        );

        renderCatalogue();

        expect(
            await screen.findByText(
                "Unable to load the subjects"
            )
        ).toBeInTheDocument();
    });
});

describe("the subject actions", () => {
    test("the subject dialog asks for descriptions, not scores", async () => {
        const user = userEvent.setup();

        renderCatalogue();

        const dialog = await openAddDialog(user);

        //the correction this page exists under: a mark belongs to a
        //student, so the catalogue never asks for one
        expect(
            dialog.querySelector('input[name="term1Score"]')
        ).toBeNull();

        expect(
            dialog.querySelector('input[name="term2Score"]')
        ).toBeNull();

        expect(
            dialog.querySelector(
                'textarea[name="term1Description"]'
            )
        ).not.toBeNull();

        expect(
            dialog.querySelector(
                'textarea[name="term2Description"]'
            )
        ).not.toBeNull();
    });

    test("adds a subject from the dialog", async () => {
        const user = userEvent.setup();

        renderCatalogue();

        const dialog = await openAddDialog(user);

        const name = dialog.querySelector(
            'input[name="name"]'
        );

        const term1Description =
            dialog.querySelector(
                'textarea[name="term1Description"]'
            );

        await user.type(name, "English");
        await user.type(
            term1Description,
            "Reading and writing"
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
            name: "English",
            term1: {
                description: "Reading and writing"
            },
            term2: {
                description: ""
            }
        });
    });

    test("refuses a nameless subject before calling the API", async () => {
        const user = userEvent.setup();

        renderCatalogue();

        await openAddDialog(user);

        await user.click(
            screen.getByRole("button", {
                name: "Add subject"
            })
        );

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent(
            "Subject name is required"
        );

        expect(createSubject).not.toHaveBeenCalled();
    });

    test("edits a subject through the same dialog", async () => {
        const user = userEvent.setup();

        getSubjects.mockResolvedValue([subject()]);

        renderCatalogue();

        await findName("Mathematics");

        await user.click(
            screen.getByLabelText("Edit Mathematics")
        );

        const dialog = screen.getByRole("dialog", {
            name: "Edit subject"
        });

        const term2Description =
            dialog.querySelector(
                'textarea[name="term2Description"]'
            );

        //prefilled from the subject
        expect(term2Description).toHaveValue(
            "Geometry and statistics"
        );

        await user.clear(term2Description);
        await user.type(
            term2Description,
            "Geometry, revised"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Save changes"
            })
        );

        await waitFor(() =>
            expect(updateSubject).toHaveBeenCalledTimes(1)
        );

        expect(updateSubject).toHaveBeenCalledWith(
            "s-1",
            expect.objectContaining({
                name: "Mathematics",
                term2: {
                    description: "Geometry, revised"
                }
            })
        );
    });

    test("asks before deleting, then removes the subject", async () => {
        const user = userEvent.setup();

        getSubjects.mockResolvedValue([subject()]);

        renderCatalogue();

        await findName("Mathematics");

        await user.click(
            screen.getByLabelText("Delete Mathematics")
        );

        expect(
            screen.getByRole("dialog", {
                name: "Delete subject"
            })
        ).toBeInTheDocument();

        await user.click(
            screen.getByRole("button", { name: "Delete" })
        );

        await waitFor(() =>
            expect(deleteSubject).toHaveBeenCalledWith("s-1")
        );
    });
});
