import type { Lines } from "lib/parse-resume-from-pdf/types";

const CUSTOM_DATE_REGEX =
  /(?:19|20)\d{2}(?:[./-]\d{1,2})?(?:\s*(?:~|〜|～|–|—|to|-)\s*(?:(?:19|20)\d{2}(?:[./-]\d{1,2})?|present|現在))?/i;
const CUSTOM_URL_LINE_REGEX =
  /^(?:\[[^\]]+\]\([^)]+\)|https?:\/\/\S+|(?:www\.)?[\w.-]+\.[a-z]{2,}(?:\/\S*)?)$/i;
const CUSTOM_BULLET_REGEX = /^[\s•∙⋅⦁●⬤⚬○]+/;

const getLineText = (line: Lines[number]) =>
  line
    .map((item) =>
      item.linkUrl ? `[${item.text}](${item.linkUrl})` : item.text
    )
    .join(" ")
    .trim();

const appendWrappedLine = (previous: string, next: string) => {
  const left = previous.trimEnd();
  const right = next.trimStart();
  return /[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)
    ? `${left} ${right}`
    : `${left}${right}`;
};

export const parseCustomSection = (lines: Lines) => {
  const descriptions: string[] = [];
  const contentLines = lines.filter(line => getLineText(line));
  const bulletXPositions = contentLines
    .filter((line) => CUSTOM_BULLET_REGEX.test(getLineText(line)))
    .map((line) => line[0]?.x ?? 0);
  const firstBulletX = Math.min(...bulletXPositions);

  contentLines.forEach((line) => {
    const text = getLineText(line);
    if (CUSTOM_URL_LINE_REGEX.test(text)) {
      descriptions.push(text.startsWith("[") ? text : `[${text}](${text})`);
      return;
    }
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
      const date = text.match(CUSTOM_DATE_REGEX);
      const title = date && text.endsWith(date[0])
        ? text.slice(0, date.index).trim()
        : "";
      descriptions.push(title && date ? `### ${title} · ${date[0]}` : `### ${text}`);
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
