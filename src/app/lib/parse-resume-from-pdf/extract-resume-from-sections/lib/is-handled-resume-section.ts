const HANDLED_RESUME_SECTION_KEYWORDS = [
  "experience",
  "employment",
  "history",
  "job",
  "education",
  "project",
  "skill",
  "summary",
  "objective",
  "course",
  "profile",
];

export const isHandledResumeSection = (sectionName: string) =>
  HANDLED_RESUME_SECTION_KEYWORDS.some((keyword) =>
    sectionName.toLowerCase().includes(keyword)
  );
