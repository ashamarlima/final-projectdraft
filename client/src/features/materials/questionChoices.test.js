import { describe, expect, it } from "vitest";

import { getQuestionChoices } from "./questionChoices";

const question = (overrides = {}) => ({
  kind: "question",
  title: "Question 3",
  text: "",
  ...overrides
});

describe("getQuestionChoices", () => {
  it("uses the stored options from a fresh scan", () => {
    expect(
      getQuestionChoices(
        question({
          options: [
            { label: "A", text: "Oxygen" },
            { label: "B", text: "Carbon dioxide" },
            { label: "C", text: "Nitrogen" }
          ]
        })
      )
    ).toEqual([
      { label: "A", text: "Oxygen" },
      { label: "B", text: "Carbon dioxide" },
      { label: "C", text: "Nitrogen" }
    ]);
  });

  it("reads options printed on separate lines", () => {
    expect(
      getQuestionChoices(
        question({
          text:
            "Which gas do plants absorb?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen"
        })
      )
    ).toEqual([
      { label: "A", text: "Oxygen" },
      { label: "B", text: "Carbon dioxide" },
      { label: "C", text: "Nitrogen" }
    ]);
  });

  it("reads options printed inline or in parentheses", () => {
    expect(
      getQuestionChoices(
        question({
          text:
            "Choose the correct unit. (A) metre (B) litre (C) kilogram"
        })
      )
    ).toEqual([
      { label: "A", text: "metre" },
      { label: "B", text: "litre" },
      { label: "C", text: "kilogram" }
    ]);
  });

  it("does not mistake prose for a set of choices", () => {
    expect(
      getQuestionChoices(
        question({
          text:
            "Vitamin A. It is important for vision and healthy skin."
        })
      )
    ).toEqual([]);
  });

  it("ignores sections, short-answer questions and single options", () => {
    expect(
      getQuestionChoices({
        kind: "section",
        title: "Photosynthesis",
        text: "A. Oxygen\nB. Carbon dioxide"
      })
    ).toEqual([]);

    expect(
      getQuestionChoices(
        question({
          text: "Explain why leaves are green."
        })
      )
    ).toEqual([]);

    expect(
      getQuestionChoices(
        question({
          text: "Which gas?\nA. Oxygen"
        })
      )
    ).toEqual([]);
  });
});
