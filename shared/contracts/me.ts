import { z } from "zod";
import { GradescopeChoicesSchema } from "./gradescope";
import { FACULTIES, MAX_FACULTIES } from "../domain/faculty";
import { PLUGIN_IDS } from "../domain/plugins";
import { SEMESTER_CODE_RE } from "../domain/semester";

export const LOCALES = ["he", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const PrefsSchema = z
  .object({
    anonymousByDefault: z.boolean().optional(),
    workWeekShowWeekend: z.boolean().optional(),
    dismissedSetupChecklist: z.boolean().optional(),
    skippedOnboardingSteps: z.array(z.string().max(40)).max(20).optional(),
    /** The onboarding path: with the companion extension or without it. */
    onboardingPath: z.enum(["with", "without"]).optional(),
    /** The tools the student picked in onboarding: it connects only these. Missing: the defaults (shared/domain/plugins.ts). */
    onboardingTools: z.array(z.enum(PLUGIN_IDS)).max(PLUGIN_IDS.length).optional(),
    /** Plugins the student disconnected that would otherwise come back by themselves (WeBWorK syncs from the extension). */
    disabledPlugins: z.array(z.enum(["webwork"])).max(4).optional(),
    /** Gradescope courses the student matched by hand, or chose not to import (null). */
    gradescopeCourses: GradescopeChoicesSchema.optional(),
    /** Gradescope questions fold into their Moodle homework's card. Missing: on. */
    joinMoodleTwins: z.boolean().optional(),
    /** Gradescope questions of one homework, outside a Moodle card, share one card. Missing: on. */
    joinGradescopeQuestions: z.boolean().optional(),
    /** Usage counts (docs/analytics.md). false: turned off. Missing: on. */
    analytics: z.boolean().optional(),
    /** The student closed the notice that announced usage counts. */
    analyticsNoticeSeen: z.boolean().optional(),
    shabbatMode: z.boolean().optional(),
    quietHours: z.object({ from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/) }).optional(),
  })
  .strict();
export type Prefs = z.infer<typeof PrefsSchema>;

export const FlagsSchema = z.record(z.string(), z.boolean());

export const MeSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  locale: z.enum(LOCALES),
  theme: z.enum(THEMES),
  grammaticalGender: z.enum(["m", "f", "plural"]).nullable(),
  role: z.enum(["user", "verified", "moderator", "admin"]),
  technionVerified: z.boolean(),
  currentSemester: z.string().nullable(),
  /** The Technion faculties, in the order picked. Empty: not picked yet. */
  faculties: z.array(z.enum(FACULTIES)).max(MAX_FACULTIES),
  prefs: PrefsSchema,
  onboardedAt: z.string().nullable(),
  flags: FlagsSchema,
});
export type Me = z.infer<typeof MeSchema>;

export const PatchMeBody = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    locale: z.enum(LOCALES).optional(),
    theme: z.enum(THEMES).optional(),
    grammaticalGender: z.enum(["m", "f", "plural"]).nullable().optional(),
    currentSemester: z.string().regex(SEMESTER_CODE_RE).optional(),
    faculties: z
      .array(z.enum(FACULTIES))
      .min(1)
      .max(MAX_FACULTIES)
      .refine((list) => new Set(list).size === list.length, "duplicate")
      .optional(),
    prefs: PrefsSchema.optional(),
    onboarded: z.literal(true).optional(),
  })
  .strict();
export type PatchMe = z.infer<typeof PatchMeBody>;

export const DeleteMeBody = z
  .object({
    confirm: z.literal("DELETE"),
    keepInsightsAnonymous: z.boolean().default(false),
  })
  .strict();
