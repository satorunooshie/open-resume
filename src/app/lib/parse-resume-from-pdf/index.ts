import type { ShowForm } from "lib/redux/settingsSlice";
import { readPdf } from "lib/parse-resume-from-pdf/read-pdf";
import { groupTextItemsIntoLines } from "lib/parse-resume-from-pdf/group-text-items-into-lines";
import { groupLinesIntoSections } from "lib/parse-resume-from-pdf/group-lines-into-sections";
import { extractResumeFromSections } from "lib/parse-resume-from-pdf/extract-resume-from-sections";
import { isHandledResumeSection } from "lib/parse-resume-from-pdf/extract-resume-from-sections/lib/is-handled-resume-section";

/**
 * Resume parser util that parses a resume from a resume pdf file
 *
 * The parser works best on single-column resumes. It supports English resumes and
 * Japanese/CJK text in profile, work experience, and education sections.
 */
export const parseResumeFromPdf = async (fileUrl: string) => {
  // Step 1. Read a pdf resume file into text items to prepare for processing
  const textItems = await readPdf(fileUrl);

  // Step 2. Group text items into lines
  const lines = groupTextItemsIntoLines(textItems);

  // Step 3. Group lines into sections
  const sections = groupLinesIntoSections(lines);

  // Step 4. Extract resume from sections
  const resume = extractResumeFromSections(sections);
  const customSectionNames = Object.keys(sections).filter(
    (sectionName) => !isHandledResumeSection(sectionName)
  );

  const formsOrder: ShowForm[] = [];
  for (const heading of Object.keys(sections)) {
    const form = customSectionNames.includes(heading)
      ? "custom"
      : /work|experience|employment|history|job/i.test(heading)
      ? "workExperiences"
      : /education/i.test(heading)
      ? "educations"
      : /project/i.test(heading)
      ? "projects"
      : /skill/i.test(heading)
      ? "skills"
      : undefined;
    if (form && !formsOrder.includes(form)) formsOrder.push(form);
  }
  return {
    formsOrder,
    resume,
    sectionHeadings:
      customSectionNames.length === 1 ? { custom: customSectionNames[0] } : {},
    showCustomDescriptionsAsText: customSectionNames.length > 0,
  };
};
