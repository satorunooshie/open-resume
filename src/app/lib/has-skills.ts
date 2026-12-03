import type { ResumeSkills } from "lib/redux/types";

export const hasSkills = ({ descriptions, featuredSkills }: ResumeSkills) =>
  descriptions.some((text) => text.trim()) ||
  featuredSkills.some(({ skill }) => skill.trim());
