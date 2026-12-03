import type { ResumeWorkExperience } from "lib/redux/types";
import type {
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

const extractCjkWorkExperience = (
  lines: import("lib/parse-resume-from-pdf/types").Lines
) => {
  const workExperiences: ResumeWorkExperience[] = [];
  const workExperiencesScores: unknown[] = [];
  const lineTexts = lines.map((line) =>
    line
      .map((item) => item.text)
      .join(" ")
      .trim()
  );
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
    const firstBulletIndex = bodyTexts.findIndex((text) =>
      BULLET_REGEX.test(text)
    );
    const summary = joinCjkLines(
      firstBulletIndex < 0 ? bodyTexts : bodyTexts.slice(0, firstBulletIndex)
    );
    const descriptions =
      firstBulletIndex < 0
        ? []
        : getBulletPointsFromLines(bodyLines.slice(firstBulletIndex));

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
