import type { Lines } from "lib/parse-resume-from-pdf/types";

const CUSTOM_DATE_REGEX =
  /(?:19|20)\d{2}(?:[./-]\d{1,2})?(?:\s*(?:~|〜|～|–|—|to|-)\s*(?:(?:19|20)\d{2}(?:[./-]\d{1,2})?|present|現在))?/i;
const CUSTOM_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?[\w.-]+\.[a-z]{2,}(?:\/[\w./-]*)?/i;
const CUSTOM_BULLET_REGEX = /^[\s•∙⋅⦁●⬤⚬○]+/;

const appendWrappedLine = (previous: string, next: string) => {
  const left = previous.trimEnd();
  const right = next.trimStart();
  return /[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)
    ? `${left} ${right}`
    : `${left}${right}`;
};

export const parseCustomSection = (lines: Lines) => {
  const lineTexts = lines.map((line) =>
    line
      .map((item) => item.text)
      .join(" ")
      .trim()
  );
  const dateIndex = lineTexts.findIndex((text) => CUSTOM_DATE_REGEX.test(text));
  const date =
    dateIndex >= 0
      ? lineTexts[dateIndex].match(CUSTOM_DATE_REGEX)?.[0] ?? ""
      : "";
  const titleFromDate =
    dateIndex >= 0
      ? lineTexts[dateIndex].replace(CUSTOM_DATE_REGEX, "").trim()
      : "";
  const urlIndex = lineTexts.findIndex((text) => CUSTOM_URL_REGEX.test(text));
  const titleIndex = titleFromDate
    ? dateIndex
    : lineTexts.findIndex(
        (text, index) =>
          index > dateIndex &&
          Boolean(text) &&
          !CUSTOM_URL_REGEX.test(text) &&
          !CUSTOM_BULLET_REGEX.test(text)
      );
  const title = titleFromDate || (titleIndex >= 0 ? lineTexts[titleIndex] : "");
  const descriptions: string[] = [];

  if (title || date) {
    descriptions.push(`### ${[title, date].filter(Boolean).join(" · ")}`);
  }
  if (urlIndex >= 0) {
    const url = lineTexts[urlIndex].match(CUSTOM_URL_REGEX)?.[0] ?? "";
    descriptions.push(`[${url}](${url})`);
  }

  const contentStart = Math.max(dateIndex, titleIndex, urlIndex) + 1;
  const contentLines = lines.slice(contentStart);
  const bulletXPositions = contentLines
    .filter((line) =>
      CUSTOM_BULLET_REGEX.test(
        line
          .map((item) => item.text)
          .join(" ")
          .trim()
      )
    )
    .map((line) => line[0]?.x ?? 0);
  const firstBulletX = Math.min(...bulletXPositions);

  contentLines.forEach((line) => {
    const text = line
      .map((item) => item.text)
      .join(" ")
      .trim();
    if (!text || CUSTOM_URL_REGEX.test(text)) return;
    const x = line[0]?.x ?? firstBulletX;
    if (CUSTOM_BULLET_REGEX.test(text)) {
      const level = Number.isFinite(firstBulletX)
        ? Math.max(0, Math.round((x - firstBulletX) / 12))
        : 0;
      descriptions.push(
        `${"    ".repeat(level)}- ${text
          .replace(CUSTOM_BULLET_REGEX, "")
          .trim()}`
      );
      return;
    }

    const isBold = line.some((item) =>
      item.fontName.toLowerCase().includes("bold")
    );
    if (isBold && x < firstBulletX - 2) {
      descriptions.push(`### ${text}`);
    } else if (
      descriptions.length > 0 &&
      !descriptions[descriptions.length - 1].startsWith("### ") &&
      !/^\[[^\]]+\]\([^)]+\)$/.test(descriptions[descriptions.length - 1])
    ) {
      const lastIndex = descriptions.length - 1;
      descriptions[lastIndex] = appendWrappedLine(
        descriptions[lastIndex],
        text
      );
    } else {
      descriptions.push(text);
    }
  });

  return descriptions;
};
