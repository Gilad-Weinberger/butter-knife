/**
 * The 12-color course palette (PRD §6.4.2). The slot for a course is assigned
 * in the database (private.course_color_index); enrollment-level overrides
 * avoid collisions among one user's courses.
 */

export interface CourseColor {
  name: string;
  bar: string; // course bar and dots (>= 3:1 on surface)
  tint: string; // event backgrounds
  ink: string; // text on tint (>= 4.5:1)
}

export const COURSE_COLORS: readonly CourseColor[] = [
  { name: "sky", bar: "#6FA8DC", tint: "#DCEBF8", ink: "#1F4E79" },
  { name: "indigo", bar: "#5C6BC0", tint: "#E3E6F5", ink: "#2C3573" },
  { name: "mint", bar: "#8EB849", tint: "#E3EFD0", ink: "#3D4A22" },
  { name: "lilac", bar: "#9B7FC6", tint: "#ECE4F6", ink: "#4A3470" },
  { name: "peach", bar: "#F0A577", tint: "#FCE6D8", ink: "#7A3A14" },
  { name: "terracotta", bar: "#C9694A", tint: "#F6DDD3", ink: "#6E2A15" },
  { name: "teal", bar: "#4FA3A0", tint: "#D7EDEC", ink: "#1D4E4C" },
  { name: "rose", bar: "#D97D97", tint: "#F8E0E7", ink: "#6E2639" },
  { name: "olive", bar: "#8F8E3C", tint: "#ECEBD2", ink: "#45441A" },
  { name: "sand", bar: "#C2A27A", tint: "#F1E7DA", ink: "#5C4628" },
  { name: "slate", bar: "#7D8AA3", tint: "#E3E7EE", ink: "#333C4F" },
  { name: "plum", bar: "#9A5A86", tint: "#F0DFEA", ink: "#4E2442" },
];

export const COURSE_COLOR_COUNT = COURSE_COLORS.length;

export function courseColor(index: number): CourseColor {
  const i = ((Math.trunc(index) % COURSE_COLOR_COUNT) + COURSE_COLOR_COUNT) % COURSE_COLOR_COUNT;
  return COURSE_COLORS[i] as CourseColor;
}

/**
 * Picks a slot for a new enrollment: the course's default slot if no other
 * course of this user uses it, else the first free slot, else the default.
 */
export function avoidCollision(defaultIndex: number, usedByUser: readonly number[]): number {
  const used = new Set(usedByUser);
  if (!used.has(defaultIndex)) return defaultIndex;
  for (let step = 1; step < COURSE_COLOR_COUNT; step++) {
    const candidate = (defaultIndex + step) % COURSE_COLOR_COUNT;
    if (!used.has(candidate)) return candidate;
  }
  return defaultIndex;
}
