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

import StudentDashboard from "./StudentDashboard";
import {
    getCourseCatalogue,
    getSubjects
} from "../subjects/subjectsAPI";
import { fetchClassNotifications } from "../users/userAPI";

vi.mock("../subjects/subjectsAPI", () => ({
    getSubjects: vi.fn(),
    getCourseCatalogue: vi.fn()
}));

vi.mock("../users/userAPI", () => ({
    fetchClassNotifications: vi.fn()
}));

vi.mock("./DashboardPage", () => ({ default: () => <div>Dashboard view</div> }));
vi.mock("./LearnPage", () => ({ default: () => <div>Learn history view</div> }));
vi.mock("./SubjectPage", () => ({
    default: ({ subject, courseId }) => (
        <div>{courseId ? `Course content ${courseId}` : `Subject content ${subject}`}</div>
    )
}));
vi.mock("./BrowseCoursesPage", () => ({ default: () => <div>Browse course catalogue</div> }));
vi.mock("./QuizPage", () => ({ default: () => <div>Quiz page</div> }));
vi.mock("./LeaderboardPage", () => ({ default: () => <div>Leaderboard page</div> }));
vi.mock("./AchievementsPage", () => ({ default: () => <div>Achievements page</div> }));
vi.mock("./ProfilePage", () => ({ default: () => <div>Profile page</div> }));
vi.mock("./StudentGrade", () => ({ default: () => <div>Grades page</div> }));
vi.mock("../notes/NotesPage", () => ({ default: () => <div>Notes page</div> }));
vi.mock("../notes/NoteViewPage", () => ({ default: () => <div>Note view</div> }));
vi.mock("../materials/LessonAIView", () => ({ default: () => <div>Lesson tools</div> }));
vi.mock("../chat/ClassChat", () => ({ default: () => <div>Class chat</div> }));
vi.mock("../chat/ClassNotifications", () => ({ default: () => <div>Notifications list</div> }));
vi.mock("../chat/NotificationDrawer", () => ({
    default: ({ children }) => <div>{children}</div>
}));

const student = {
    _id: "student-1",
    name: "Sam Student",
    level: 2,
    xp: 200
};

const approvedCourse = {
    _id: "course-1",
    name: "Biology 101",
    myEnrollment: "approved"
};

const pendingCourse = {
    _id: "course-2",
    name: "Pending Physics",
    myEnrollment: "pending"
};

function renderDashboard(path = "/learn") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route
                    path="*"
                    element={
                        <StudentDashboard
                            student={student}
                            onLogout={vi.fn()}
                        />
                    }
                />
            </Routes>
        </MemoryRouter>
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    getSubjects.mockResolvedValue([
        { name: "Mathematics" },
        { name: "Science" }
    ]);
    getCourseCatalogue.mockResolvedValue([
        approvedCourse,
        pendingCourse
    ]);
    fetchClassNotifications.mockResolvedValue({ notifications: [] });
});

describe("student Learn and Courses navigation", () => {
    test("keeps catalogue subjects in Learn and places Courses below it in the rail", async () => {
        renderDashboard();

        const learnRailLink = await screen.findByRole("link", { name: "Learn" });
        const coursesRailLink = screen.getByRole("link", { name: "Courses" });

        expect(learnRailLink.compareDocumentPosition(coursesRailLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.getByRole("link", { name: "Mathematics" })).toHaveAttribute("href", "/subjects/Mathematics");
        expect(screen.getByRole("link", { name: "Science" })).toHaveAttribute("href", "/subjects/Science");
        expect(screen.queryByRole("link", { name: "Biology 101" })).not.toBeInTheDocument();
    });

    test("lists approved courses in the Courses pills and opens their course route", async () => {
        const user = userEvent.setup();

        renderDashboard();

        await user.click(await screen.findByRole("link", { name: "Courses" }));

        const coursePill = await screen.findByRole("link", { name: "Biology 101" });
        expect(coursePill).toHaveAttribute("href", "/courses/course-1");
        expect(screen.queryByRole("link", { name: "Pending Physics" })).not.toBeInTheDocument();
        expect(screen.getByText("Browse course catalogue")).toBeInTheDocument();

        await user.click(coursePill);

        expect(await screen.findByText("Course content course-1")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("aria-current", "page");
    });
});
