import { parseCustomSection } from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/parse-custom-section";
import type { Lines, TextItem } from "lib/parse-resume-from-pdf/types";

const makeItem = (
  text: string,
  x: number,
  fontName = "Regular",
  linkUrl?: string
): TextItem => ({
  text,
  x,
  y: 700,
  width: text.length * 5,
  height: 10,
  fontName,
  hasEOL: true,
  linkUrl,
});
const makeLine = (
  text: string,
  x: number,
  fontName = "Regular"
): TextItem[] => [makeItem(text, x, fontName)];

describe("custom PDF section parsing", () => {
  it("keeps dates, links, summaries, and nested bullets in an unknown section", () => {
    const lines: Lines = [
      makeLine("Example Talk 2024 ~ 2025", 60, "Bold"),
      makeLine("https://example.org", 60),
      makeLine("A short summary of the talk.", 60),
      makeLine("• 2025", 66),
      [
        makeItem("• ", 78),
        makeItem(
          "Example session",
          92,
          "Regular",
          "https://example.org/session"
        ),
      ],
    ];

    expect(parseCustomSection(lines)).toEqual([
      "### Example Talk · 2024 ~ 2025",
      "[https://example.org](https://example.org)",
      "A short summary of the talk.",
      "- 2025",
      "    - [Example session](https://example.org/session)",
    ]);
  });
});

it("preserves content before a dated bullet and multiple standalone links", () => {
  const values = ["Intro", "• 2024", "https://example.org/a?q=1", "https://example.org/b"];
  expect(parseCustomSection(values.map(value => makeLine(value, 60)))).toEqual([
    "Intro", "- 2024", "[https://example.org/a?q=1](https://example.org/a?q=1)",
    "[https://example.org/b](https://example.org/b)"
  ]);
});
