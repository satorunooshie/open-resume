import type { ResumeWorkExperience } from "lib/redux/types";
import type {
  Line,
  TextItem,
  FeatureSet,
  ResumeSectionToLines,
} from "lib/parse-resume-from-pdf/types";
import { getSectionLinesByKeywords } from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/get-section-lines";
import {
  DATE_FEATURE_SETS,
  hasNumber,
  getHasText,
  isBold,
} from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/common-features";
import { divideSectionIntoSubsections } from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/subsections";
import { getTextWithHighestFeatureScore } from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/feature-scoring-system";
import {
  getBulletPointsFromLines,
  getDescriptionsLineIdx,
} from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/bullet-points";

// prettier-ignore
const WORK_EXPERIENCE_KEYWORDS_LOWERCASE = ['work', 'experience', 'employment', 'history', 'job'];
// prettier-ignore
const JOB_TITLES = ['Accountant', 'Administrator', 'Advisor', 'Agent', 'Analyst', 'Apprentice', 'Architect', 'Assistant', 'Associate', 'Auditor', 'Bartender', 'Biologist', 'Bookkeeper', 'Buyer', 'Carpenter', 'Cashier', 'CEO', 'Clerk', 'Co-op', 'Co-Founder', 'Consultant', 'Coordinator', 'CTO', 'Developer', 'Designer', 'Director', 'Driver', 'Editor', 'Electrician', 'Engineer', 'Extern', 'Founder', 'Freelancer', 'Head', 'Intern', 'Janitor', 'Journalist', 'Laborer', 'Lawyer', 'Lead', 'Manager', 'Mechanic', 'Member', 'Nurse', 'Officer', 'Operator', 'Operation', 'Photographer', 'President', 'Producer', 'Recruiter', 'Representative', 'Researcher', 'Sales', 'Server', 'Scientist', 'Specialist', 'Supervisor', 'Teacher', 'Technician', 'Trader', 'Trainee', 'Treasurer', 'Tutor', 'Vice', 'VP', 'Volunteer', 'Webmaster', 'Worker'];

const hasJobTitle = (item: TextItem) =>
  JOB_TITLES.some((jobTitle) =>
    item.text.split(/\s/).some((word) => word === jobTitle)
  );
const hasMoreThan5Words = (item: TextItem) => item.text.split(/\s/).length > 5;
const JOB_TITLE_FEATURE_SET: FeatureSet[] = [
  [hasJobTitle, 4],
  [hasNumber, -4],
  [hasMoreThan5Words, -2],
];

const hasCJK = (text: string) =>
  /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff]/.test(text);
const DATE_TEXT_REGEX =
  /(?:19|20)\d{2}(?:[./-]\d{1,2})?(?:\s*(?:~|〜|–|—|to|-)\s*(?:(?:19|20)\d{2}(?:[./-]\d{1,2})?|present|現在))?/i;
const URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?[\w.-]+\.[a-z]{2,}(?:\/[\w./-]*)?/i;
const BULLET_REGEX = /^[\s•∙⋅⦁●⬤⚬○]+/;
const BULLET_CHARACTER_REGEX = /[•∙⋅⦁●⬤⚬○]/g;
const CJK_REGEX = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff]/;

const joinCjkLines = (lines: string[]) => {
  let result = "";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!result) {
      result = line;
      continue;
    }
    const previous = result[result.length - 1];
    const first = line[0];
    result +=
      /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff]/.test(previous) ||
      /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff]/.test(first)
        ? line
        : ` ${line}`;
  }
  return result;
};

// A link boundary can split a word into adjacent PDF text runs.
const getWorkLineText = (line: Line) => {
  let text = "";
  for (let i = 0; i < line.length; i++) {
    const item = line[i];
    const previous = line[i - 1];
    const gap = previous ? item.x - previous.x - previous.width : 0;
    if (
      previous &&
      gap > item.height * 0.12 &&
      !/\s$/.test(text) &&
      !/^\s/.test(item.text)
    ) {
      text += " ";
    }
    text += item.text;
  }
  return text.trim();
};

const joinWrappedText = (previous: string, next: string) => {
  const left = previous.trimEnd();
  const right = next.trimStart();
  if (!left) return right;
  if (!right) return left;
  return /[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)
    ? `${left} ${right}`
    : `${left}${right}`;
};

const extractStructuredDescriptions = (
  lines: import("lib/parse-resume-from-pdf/types").Lines
) => {
  const bulletXPositions = lines
    .filter((line) => BULLET_REGEX.test(getWorkLineText(line)))
    .map((line) => line[0]?.x ?? 0);
  const firstBulletX = Math.min(...bulletXPositions);
  const descriptions: string[] = [];

  const appendContinuation = (text: string) => {
    const lastIndex = descriptions.length - 1;
    if (lastIndex >= 0) {
      descriptions[lastIndex] = joinWrappedText(descriptions[lastIndex], text);
    }
  };

  const appendBullet = (text: string, x: number) => {
    const level = Number.isFinite(firstBulletX)
      ? Math.max(0, Math.round((x - firstBulletX) / 12))
      : 0;
    descriptions.push(`${"    ".repeat(level)}- ${text.trim()}`);
  };

  for (const line of lines) {
    const rawText = getWorkLineText(line);
    if (!rawText) continue;
    const x = line[0]?.x ?? firstBulletX;
    const isBoldLine = line.some((item) =>
      item.fontName.toLowerCase().includes("bold")
    );
    const firstMarkerIndex = rawText.search(BULLET_CHARACTER_REGEX);
    const startsWithBullet =
      firstMarkerIndex === 0 || BULLET_REGEX.test(rawText);

    if (firstMarkerIndex >= 0) {
      const prefix = startsWithBullet
        ? ""
        : rawText.slice(0, firstMarkerIndex).trim();
      if (prefix) appendContinuation(prefix);
      const bulletText = rawText
        .slice(firstMarkerIndex)
        .split(BULLET_CHARACTER_REGEX);
      for (const item of bulletText) {
        if (item.trim()) appendBullet(item, x);
      }
      continue;
    }

    if (isBoldLine && x <= firstBulletX) {
      descriptions.push(`### ${rawText}`);
    } else {
      appendContinuation(rawText);
    }
  }
  return descriptions;
};

const extractCjkWorkExperience = (
  lines: import("lib/parse-resume-from-pdf/types").Lines
) => {
  const workExperiences: ResumeWorkExperience[] = [];
  const workExperiencesScores: unknown[] = [];
  const lineTexts = lines.map((line) => getWorkLineText(line));
  const jobTitleRegex =
    /engineer|developer|intern|contractor|manager|designer|lead|researcher|consultant|analyst|architect|director/i;
  const dateIndexes = lineTexts
    .map((text, index) =>
      DATE_TEXT_REGEX.test(text) && jobTitleRegex.test(text) ? index : -1
    )
    .filter((index) => index >= 0);

  const companyStarts = dateIndexes.map((dateIndex, entryIndex) => {
    const previousDateIndex = dateIndexes[entryIndex - 1] ?? -1;
    let urlIndex = -1;
    for (let index = dateIndex - 1; index > previousDateIndex; index--) {
      if (URL_REGEX.test(lineTexts[index])) {
        urlIndex = index;
        break;
      }
    }
    return urlIndex >= 0 ? urlIndex - 1 : previousDateIndex + 1;
  });

  for (let entryIndex = 0; entryIndex < dateIndexes.length; entryIndex++) {
    const dateIndex = dateIndexes[entryIndex];
    const previousDateIndex = dateIndexes[entryIndex - 1] ?? -1;
    const companyStart = companyStarts[entryIndex];
    let urlIndex = -1;
    for (let index = dateIndex - 1; index > previousDateIndex; index--) {
      if (URL_REGEX.test(lineTexts[index])) {
        urlIndex = index;
        break;
      }
    }
    const date = lineTexts[dateIndex].match(DATE_TEXT_REGEX)?.[0] ?? "";
    const titleAndDate = lineTexts[dateIndex];
    const jobTitle = titleAndDate
      .replace(DATE_TEXT_REGEX, "")
      .replace(/\s+/g, " ")
      .trim();
    const rawCompany = (lineTexts[companyStart] ?? "").trim();
    const companyMatch = rawCompany.match(
      /([A-Z][A-Za-z0-9&.,'’ -]*(?:Group|Inc\.?|Ltd\.?|LLC|Co\.?|Company))\s*$/
    );
    const company = companyMatch?.[1]?.trim() || rawCompany;
    const companyUrl =
      urlIndex >= 0 ? lineTexts[urlIndex].match(URL_REGEX)?.[0] ?? "" : "";
    const companyDescriptionStart =
      urlIndex >= 0 ? urlIndex + 1 : companyStart + 1;
    const companyDescription = joinCjkLines(
      lineTexts.slice(companyDescriptionStart, dateIndex)
    );
    const nextCompanyStart = companyStarts[entryIndex + 1] ?? lines.length;
    const nextCompanyRaw = lineTexts[nextCompanyStart] ?? "";
    const nextCompanyMatch = nextCompanyRaw.match(
      /([A-Z][A-Za-z0-9&.,'’ -]*(?:Group|Inc\.?|Ltd\.?|LLC|Co\.?|Company))\s*$/
    );
    const nextCompanyIsAttachedToBody =
      nextCompanyRaw.length > 40 && Boolean(nextCompanyMatch);
    const bodyEnd = nextCompanyStart + (nextCompanyIsAttachedToBody ? 1 : 0);
    const bodyLines = lines.slice(dateIndex + 1, bodyEnd);
    const bodyTexts = lineTexts
      .slice(dateIndex + 1, bodyEnd)
      .map((text, index) =>
        nextCompanyIsAttachedToBody &&
        dateIndex + 1 + index === nextCompanyStart
          ? text.replace(nextCompanyMatch?.[1] ?? "", "").trim()
          : text
      );
    const bodyBulletXPositions = bodyLines
      .filter((line) => BULLET_REGEX.test(getWorkLineText(line)))
      .map((line) => line[0]?.x ?? 0);
    const firstBodyBulletX = Math.min(...bodyBulletXPositions);
    const firstDescriptionIndex = bodyLines.findIndex((line) => {
      const text = getWorkLineText(line);
      const x = line[0]?.x ?? 0;
      const isBoldLine = line.some((item) =>
        item.fontName.toLowerCase().includes("bold")
      );
      return (
        BULLET_REGEX.test(text) || (isBoldLine && x < firstBodyBulletX - 2)
      );
    });
    const summary = joinCjkLines(
      firstDescriptionIndex < 0
        ? bodyTexts
        : bodyTexts.slice(0, firstDescriptionIndex)
    );
    const descriptions =
      firstDescriptionIndex < 0
        ? []
        : extractStructuredDescriptions(bodyLines.slice(firstDescriptionIndex));

    workExperiences.push({
      company,
      companyUrl,
      companyDescription,
      jobTitle,
      date,
      summary,
      descriptions,
    });
    workExperiencesScores.push({});
  }
  return { workExperiences, workExperiencesScores };
};

export const extractWorkExperience = (sections: ResumeSectionToLines) => {
  const workExperiences: ResumeWorkExperience[] = [];
  const workExperiencesScores = [];
  const lines = getSectionLinesByKeywords(
    sections,
    WORK_EXPERIENCE_KEYWORDS_LOWERCASE
  );
  if (lines.flat().some((item) => hasCJK(item.text))) {
    return extractCjkWorkExperience(lines);
  }
  const subsections = divideSectionIntoSubsections(lines);

  for (const subsectionLines of subsections) {
    const descriptionsLineIdx = getDescriptionsLineIdx(subsectionLines) ?? 2;

    const subsectionInfoTextItems = subsectionLines
      .slice(0, descriptionsLineIdx)
      .flat();
    const [date, dateScores] = getTextWithHighestFeatureScore(
      subsectionInfoTextItems,
      DATE_FEATURE_SETS
    );
    const [jobTitle, jobTitleScores] = getTextWithHighestFeatureScore(
      subsectionInfoTextItems,
      JOB_TITLE_FEATURE_SET
    );
    const COMPANY_FEATURE_SET: FeatureSet[] = [
      [isBold, 2],
      [getHasText(date), -4],
      [getHasText(jobTitle), -4],
    ];
    const [company, companyScores] = getTextWithHighestFeatureScore(
      subsectionInfoTextItems,
      COMPANY_FEATURE_SET,
      false
    );

    const subsectionDescriptionsLines =
      subsectionLines.slice(descriptionsLineIdx);
    const descriptions = getBulletPointsFromLines(subsectionDescriptionsLines);

    workExperiences.push({
      company,
      companyUrl: "",
      companyDescription: "",
      jobTitle,
      date,
      summary: "",
      descriptions,
    });
    workExperiencesScores.push({
      companyScores,
      jobTitleScores,
      dateScores,
    });
  }
  return { workExperiences, workExperiencesScores };
};
