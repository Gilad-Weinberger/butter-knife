import type { LegalText } from "./types";

const text: LegalText = {
  intro: "Cheesefork++ helps you plan your work, not do it.",
  short: [
    { icon: "calendar", text: "It's for planning, not for solutions." },
    { icon: "eye", text: "Your notes are visible only to you." },
    { icon: "graduation", text: "The course staff's rules always win." },
  ],
  sections: [
    { id: "planning", icon: "calendar", title: "Planning, not solutions", blocks: [{ p: "The site shows deadlines, helps you estimate and schedule time, and keeps your private notes. It doesn't solve homework, and it doesn't share or collect solutions." }] },
    { id: "notes", icon: "pencil", title: "Your notes are private", blocks: [{ p: "Only you see your notes. Don't paste in material that your course doesn't allow you to keep or share." }] },
    {
      id: "ai",
      icon: "bot",
      title: "Working with AI",
      blocks: [
        { p: "Connecting Claude is meant for planning: what's due, what to start with and when to work on it. Each course decides whether AI may be used for the homework itself, and how to report it." },
        { ul: ["Check the course's AI rules before you give it an assignment.", "Don't hand in AI's work as your own.", "If you're not sure, ask the course staff first."] },
      ],
    },
    { id: "future", icon: "users", title: "Shared features in the future", blocks: [{ p: "Planned features, such as course tips or study partners, will follow each course's collaboration rules: no answers, no solution sharing and a way to report misuse." }] },
    { id: "doubt", icon: "graduation", title: "When in doubt", blocks: [{ p: "The rules of the course staff and the Technion always win. If you're not sure whether something is allowed, ask them." }] },
  ],
};
export default text;
