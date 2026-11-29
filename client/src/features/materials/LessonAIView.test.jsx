import {
    beforeEach,
    describe,
    expect,
    test,
    vi
} from "vitest";
import {
    render,
    screen
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
    MemoryRouter,
    Route,
    Routes
} from "react-router-dom";

import {
    getMaterialDetail,
    getMaterialViewUrl
} from "./materialsAPI";
import LessonAIView from "./LessonAIView";

vi.mock("./materialsAPI", () => ({
    getMaterialDetail: vi.fn(),
    getMaterialViewUrl: vi.fn()
}));

vi.mock("./LessonAIChat", () => ({
    default: () => <div>Lesson AI chat panel</div>
}));

vi.mock("./LessonPdfReader", () => ({
    default: () => <div>Lesson PDF reader</div>
}));

vi.mock("./PdfViewer", () => ({
    default: () => <div>Full screen PDF viewer</div>
}));

vi.mock("../notes/Flashcards", () => ({
    default: () => <div>Lesson flashcards panel</div>
}));

vi.mock("../notes/Quiz", () => ({
    default: () => <div>Lesson quiz panel</div>
}));

const material = {
    _id: "lesson-1",
    title: "Fractions",
    subject: "Mathematics",
    grade: "8",
    unit: 2,
    lesson: 1
};

function renderLesson() {
    return render(
        <MemoryRouter initialEntries={["/lessons/lesson-1"]}>
            <Routes>
                <Route
                    path="/lessons/:id"
                    element={<LessonAIView />}
                />
            </Routes>
        </MemoryRouter>
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    getMaterialDetail.mockResolvedValue({ ...material });
    getMaterialViewUrl.mockResolvedValue({ url: "/lesson.pdf" });
});

describe("lesson study tools", () => {
    test("renders Ask AI, flashcards and quiz when older lesson data omits hasText", async () => {
        const user = userEvent.setup();

        renderLesson();

        expect(
            await screen.findByRole("heading", { name: "Fractions" })
        ).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Ask AI" }));
        expect(screen.getByText("Lesson AI chat panel")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Flashcards" }));
        expect(screen.getByText("Lesson flashcards panel")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Quiz" }));
        expect(screen.getByText("Lesson quiz panel")).toBeInTheDocument();
    });

    test("explains when the server confirms that a lesson has no readable text", async () => {
        const user = userEvent.setup();
        getMaterialDetail.mockResolvedValue({
            ...material,
            hasText: false
        });

        renderLesson();

        expect(
            await screen.findByRole("heading", { name: "Fractions" })
        ).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Ask AI" }));

        expect(
            screen.getByText(/scanned or image-only PDF/i)
        ).toBeInTheDocument();
        expect(screen.queryByText("Lesson AI chat panel")).not.toBeInTheDocument();
    });
});
