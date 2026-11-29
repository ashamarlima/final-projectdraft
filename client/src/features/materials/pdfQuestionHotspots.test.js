import { describe, expect, it } from "vitest";

import {
  findQuestionRect,
  normalizePdfText
} from "./pdfQuestionHotspots";

//A page where each item is one line at a known position. The viewport is
//unscaled, so its transform is the identity.
function page(items) {
  return {
    items,
    viewport: {
      scale: 1,
      transform: [1, 0, 0, 1, 0, 0]
    }
  };
}

describe("normalizePdfText", () => {
  it("collapses whitespace, case and curly quotes", () => {
    expect(
      normalizePdfText("  What\u2019s   pH?\n ")
    ).toBe("what's ph?");
  });
});

describe("findQuestionRect", () => {
  it("spans a question that wraps across text items", () => {
    const result = findQuestionRect({
      question:
        "Question 4 Explain why chlorophyll is green.",
      ...page([
        {
          str: "Question 4",
          transform: [1, 0, 0, 10, 50, 700],
          width: 80,
          height: 10
        },
        {
          str: "Explain why chlorophyll is green.",
          transform: [1, 0, 0, 10, 50, 680],
          width: 220,
          height: 10
        }
      ])
    });

    //union of both lines, plus the 3px halo
    expect(result).toEqual({
      x: 47,
      y: 667,
      width: 226,
      height: 36
    });
  });

  it("still finds a question when the model paraphrased the opening", () => {
    const result = findQuestionRect({
      question:
        "Describe the role of chlorophyll during photosynthesis in plants",
      ...page([
        {
          str: "Describe the role of chlorophyll during",
          transform: [1, 0, 0, 10, 40, 500],
          width: 260,
          height: 10
        },
        {
          str: "photosynthesis in plants",
          transform: [1, 0, 0, 10, 40, 484],
          width: 150,
          height: 10
        }
      ])
    });

    expect(result).not.toBeNull();
    expect(result.width).toBeGreaterThan(150);
  });

  it("returns null when the question is not on the page", () => {
    expect(
      findQuestionRect({
        question: "Explain the water cycle.",
        ...page([
          {
            str: "Photosynthesis",
            transform: [1, 0, 0, 10, 40, 500],
            width: 120,
            height: 10
          }
        ])
      })
    ).toBeNull();
  });

  it("returns null for empty or malformed input", () => {
    expect(
      findQuestionRect({
        question: "Anything",
        items: [],
        viewport: { transform: [1, 0, 0, 1, 0, 0] }
      })
    ).toBeNull();

    expect(
      findQuestionRect({
        question: "Anything",
        items: [{ str: "Anything" }],
        viewport: null
      })
    ).toBeNull();
  });
});
