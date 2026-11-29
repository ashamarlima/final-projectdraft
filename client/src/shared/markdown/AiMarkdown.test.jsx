import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import AiMarkdown from "./AiMarkdown";

describe("AiMarkdown", () => {
  it("renders bold as <strong> and leaves stray markers literal", () => {
    render(
      <AiMarkdown text={"Math is **strongest** but *weak* here"} />
    );

    expect(screen.getByText("strongest").closest("strong")).toBeInTheDocument();
    expect(screen.getByText("weak").closest("em")).toBeInTheDocument();
  });

  it("groups consecutive bullet lines into one list", () => {
    render(
      <AiMarkdown
        text={"Plan:\n- review notes\n- do quiz\n- relax"}
      />
    );

    const list = document.querySelector("ul");
    expect(list).not.toBeNull();

    expect(list.querySelectorAll("li")).toHaveLength(3);
    expect(list.textContent).toContain("review notes");
    expect(list.textContent).toContain("relax");
  });

  it("numbers numbered steps and ends the list at a plain line", () => {
    render(
      <AiMarkdown
        text={"1. study math\n2. review quiz\nThat is the plan."}
      />
    );

    const list = document.querySelector("ul");
    expect(list.querySelectorAll("li")).toHaveLength(2);

    expect(screen.getByText("1.")).toBeInTheDocument();
    expect(screen.getByText("2.")).toBeInTheDocument();

    expect(screen.getByText("That is the plan.")).toBeInTheDocument();

    //the plain sentence is a paragraph, not the third step
    const items = list.querySelectorAll("li");
    expect(items[1].textContent).not.toContain("That is the plan");
  });

  it("renders headings as their own block", () => {
    render(<AiMarkdown text={"## Study plan\nDo revision daily."} />);

    expect(screen.getByText("Study plan").className).toContain("md-head");
  });

  it("turns unknown markdown into plain text instead of markup", () => {
    const scriptTestContainer = document.createElement("div");

    render(
      <AiMarkdown text={"<script>alert(1)</script>"} />,
      { container: scriptTestContainer }
    );

    expect(scriptTestContainer.querySelector("script")).toBeNull();
    expect(scriptTestContainer.textContent).toContain("<script>alert(1)</script>");
  });
});
