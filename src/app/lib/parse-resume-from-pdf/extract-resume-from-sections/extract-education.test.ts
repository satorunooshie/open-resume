import { extractEducation } from "./extract-education";

it.each(["", " - 3.5 GPA"])(
  "separates the GPA from an exported degree%s",
  (extra) => {
    const lines = ["架空大学", "Bachelor of Arts - 3.5 GPA" + extra].map(
      (text, i) => [
        {
          text,
          x: 10,
          y: 100 - i * 12,
          width: 100,
          height: 10,
          hasEOL: true,
          fontName: "Regular",
        },
      ]
    );
    expect(extractEducation({ EDUCATION: lines }).educations[0]).toMatchObject({
      degree: "Bachelor of Arts",
      gpa: "3.5",
    });
  }
);

it("joins Japanese words across wrapped education bullets and preserves English spaces", () => {
  const lines = [
    "架空大学",
    "• 資料を確",
    "認しました。",
    "• Study",
    "group",
  ].map((text, i) => [
    {
      text,
      x: 10,
      y: 100 - i * 12,
      width: 100,
      height: 10,
      hasEOL: true,
      fontName: "Regular",
    },
  ]);
  expect(
    extractEducation({ EDUCATION: lines }).educations[0].descriptions
  ).toEqual(["資料を確認しました。", "Study group"]);
});
