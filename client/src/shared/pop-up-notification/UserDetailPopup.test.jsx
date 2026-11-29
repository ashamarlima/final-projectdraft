import {
  describe,
  expect,
  test,
  vi
} from "vitest";
import { render, screen } from "@testing-library/react";

import UserDetailPopup from "./UserDetailPopup";

vi.mock("../../features/student/achievementsAPI", () => ({
  getAchievementStatsFor: vi.fn().mockResolvedValue({})
}));

describe("UserDetailPopup", () => {
  test("renders a student row from the Class Management search", () => {
    render(
      <UserDetailPopup
        user={{
          _id: "student-1",
          name: "Search Student",
          email: "search.student@example.com",
          phone: "0900000000",
          role: "student",
          classroom: "12",
          classes: [
            {
              id: "class-1",
              name: "12A3",
              grade: "12"
            }
          ]
        }}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByRole("dialog", {
        name: "Search Student details"
      })
    ).toBeInTheDocument();

    expect(screen.getByText("12A3")).toBeInTheDocument();
  });
});
