import { hasSkills } from "./has-skills";

it("shows rated skills even without descriptions", () => {
  expect(
    hasSkills({
      descriptions: [],
      featuredSkills: [{ skill: "Go", rating: 0 }],
    })
  ).toBe(true);
});

it("ignores empty skill slots and whitespace", () => {
  expect(
    hasSkills({
      descriptions: [" "],
      featuredSkills: [{ skill: "", rating: 4 }],
    })
  ).toBe(false);
});
