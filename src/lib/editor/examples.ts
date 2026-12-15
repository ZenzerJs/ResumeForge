import { defaultDesign, layouts } from "./resume-design";
import {
  createBlankResumeTypst,
  parseTypstToStructuredModel,
  serializeStructuredModelToTypst,
} from "./mode-utils";

export const examples = {
  experience: "Professional resume",
  education: "Student resume",
  skills: "Portfolio resume",
};

export function exampleSource(key: keyof typeof examples) {
  const model = parseTypstToStructuredModel(createBlankResumeTypst());
  const entry = (
    title: string,
    role: string,
    date: string,
    ...bullets: string[]
  ) => ({ id: title, title, role, date, location: "", bullets });
  const skills = (...groups: [string, string][]) =>
    groups.map(([category, items]) => ({ id: category, category, items }));
  const fields =
    key === "education"
      ? {
          fullName: "Maya Chen",
          headline: "Computer Science Student",
          location: "Portland, OR",
          email: "maya@example.com",
          github: "github.com/maya-example",
          education: [
            entry(
              "B.S. in Computer Science",
              "Portland State University",
              "Expected Jun 2027",
              "Relevant coursework in data structures, database systems, web development and human-computer interaction.",
            ),
          ],
          projects: [
            entry(
              "Campus Course Planner",
              "TypeScript, React, SQLite",
              "",
              "Built a course planner with two classmates that flags scheduling conflicts as students add classes.",
              "Designed an accessible weekly calendar and tested keyboard navigation with classmates.",
            ),
            entry(
              "Neighborhood Tree Map",
              "Python, pandas, Leaflet",
              "",
              "Cleaned a public street tree dataset and mapped species across Portland neighborhoods.",
              "Added filters for tree size and species to help users explore canopy coverage.",
            ),
          ],
          skills: skills(
            ["Languages", "Python, Java, TypeScript, SQL"],
            ["Tools", "Git, SQLite, Figma, VS Code"],
          ),
          design: {
            ...defaultDesign,
            typography: "Modern",
            color: "Slate",
          } as const,
        }
      : key === "skills"
        ? {
            fullName: "Jordan Ellis",
            headline: "Independent Product Designer",
            location: "Austin, TX",
            email: "jordan@example.com",
            skills: skills(
              [
                "Design",
                "Interaction design, prototyping, typography, design systems",
              ],
              [
                "Research",
                "User interviews, usability testing, journey mapping",
              ],
              ["Tools", "Figma, FigJam, Framer"],
            ),
            projects: [
              entry(
                "Field Notes",
                "Editorial design",
                "2026",
                "Designed a modular publishing system for a community arts magazine.",
                "Built reusable story layouts and tested the reading experience across screen sizes.",
              ),
              entry(
                "Trail Guide",
                "Mobile product design",
                "2025",
                "Interviewed hikers about planning accessible routes and prototyped a trail finder with terrain and distance filters.",
              ),
            ],
            experience: [
              entry(
                "Independent studio",
                "Freelance designer",
                "2023 – Present",
                "Partner with small teams to turn early concepts into tested product flows.",
              ),
            ],
            design: {
              ...defaultDesign,
              typography: "Simple",
              color: "Wine",
            } as const,
          }
        : {
            fullName: "Jordan Example",
            headline: "Software Engineer",
            email: "sample@example.invalid",
            location: "Seattle, WA",
            experience: [
              entry(
                "Example Lab",
                "Software Engineer",
                "2024 – Present",
                "Built a task board in TypeScript with keyboard shortcuts, saved filters and shared project views.",
                "Worked with designers to document reusable form controls and improve keyboard navigation.",
              ),
              entry(
                "North Studio",
                "Web Developer",
                "2022 – 2024",
                "Maintained a component library and wrote browser tests for the checkout flow.",
                "Interviewed support staff and simplified the returns dashboard.",
              ),
            ],
            projects: [
              entry(
                "Project Atlas",
                "TypeScript, PostgreSQL",
                "2025",
                "Designed a searchable index of project notes with tags and saved views.",
              ),
            ],
            education: [
              entry(
                "University of Washington",
                "B.S. in Computer Science",
                "2022",
              ),
            ],
            skills: skills(
              ["Languages", "TypeScript, Python, SQL"],
              ["Tools", "React, Git, PostgreSQL, Playwright"],
            ),
          };
  return serializeStructuredModelToTypst({
    ...model,
    ...fields,
    order: [...layouts[key]],
    sample: true,
  });
}
