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
  const subsections = divideSectionIntoSubsections(lines);

  for (const subsectionLines of subsections) {
    const lineTexts = subsectionLines.map((line) =>
      line
        .map((item) => item.text)
        .join(" ")
        .trim()
    );
    const dateIndex = lineTexts.findIndex((text) => DATE_TEXT_REGEX.test(text));
    if (dateIndex < 0) continue;

    const date = lineTexts[dateIndex].match(DATE_TEXT_REGEX)?.[0] ?? "";
    const beforeDate = lineTexts.slice(0, dateIndex).filter(Boolean);
    const afterDate = lineTexts.slice(dateIndex + 1);
    const company =
      beforeDate.find(
        (text) => !URL_REGEX.test(text) && !BULLET_REGEX.test(text)
      ) ?? "";
    const companyUrl =
      beforeDate
        .map((text) => text.match(URL_REGEX)?.[0] ?? "")
        .find(Boolean) ?? "";
    const companyDescription = joinCjkLines(
      beforeDate.filter((text) => text !== company && !URL_REGEX.test(text))
    );
    const jobTitleIndex = afterDate.findIndex((text) =>
      /engineer|developer|intern|contractor|manager|designer|lead|researcher/i.test(
        text
      )
    );
    const jobTitle = jobTitleIndex >= 0 ? afterDate[jobTitleIndex] : "";
    const roleLines =
      jobTitleIndex >= 0 ? afterDate.slice(jobTitleIndex + 1) : afterDate;
    const firstBulletIndex = roleLines.findIndex((text) =>
      BULLET_REGEX.test(text)
    );
    const summary = joinCjkLines(
      firstBulletIndex < 0 ? roleLines : roleLines.slice(0, firstBulletIndex)
    );
    const descriptionLines =
      firstBulletIndex < 0 ? [] : roleLines.slice(firstBulletIndex);
    const descriptions = descriptionLines.length
      ? getBulletPointsFromLines(
          subsectionLines.slice(
            dateIndex +
              1 +
              (jobTitleIndex >= 0 ? jobTitleIndex + 1 : 0) +
              firstBulletIndex
          )
        )
      : [];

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
