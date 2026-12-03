import { ResumePDFProject } from "./ResumePDFProject";
import { parseDescriptionMarkdownSegments } from "lib/description-markdown";
import { View } from "@react-pdf/renderer";
import {
  ResumePDFSection,
  ResumePDFBulletList,
} from "components/Resume/ResumePDF/common";
import { styles } from "components/Resume/ResumePDF/styles";
import type { ResumeCustom } from "lib/redux/types";

export const ResumePDFCustom = ({
  heading,
  custom,
  themeColor,
  showBulletPoints,
  isPDF,
}: {
  heading: string;
  custom: ResumeCustom;
  themeColor: string;
  showBulletPoints: boolean;
  isPDF: boolean;
}) => {
  const { descriptions } = custom;

  // Imported dated entries use the same title, date and URL layout as projects.
  const header = descriptions[0]?.match(/^### (.+) · (.+)$/);
  const url = descriptions[1]?.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
  if (
    header &&
    url &&
    !descriptions.slice(2).some((line) => line.startsWith("### "))
  ) {
    const title = parseDescriptionMarkdownSegments(header[1])
      .map((segment) => segment.text)
      .join("");
    const body = descriptions.slice(2);
    const summary =
      body[0] && !/^\s*[-*•]\s/.test(body[0]) ? body.shift()! : "";
    return (
      <ResumePDFProject
        heading={heading}
        themeColor={themeColor}
        isPDF={isPDF}
        projects={[
          {
            project: title,
            projectUrl: url[2],
            date: header[2],
            summary,
            descriptions: body,
          },
        ]}
      />
    );
  }
  return (
    <ResumePDFSection themeColor={themeColor} heading={heading}>
      <View style={{ ...styles.flexCol }}>
        <ResumePDFBulletList
          items={descriptions}
          showBulletPoints={showBulletPoints}
          isPDF={isPDF}
        />
      </View>
    </ResumePDFSection>
  );
};
