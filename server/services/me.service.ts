import "server-only";
import { PrefsSchema, type Me, type PatchMe } from "@/shared/contracts/me";
import { readFaculties } from "@/shared/domain/faculty";
import type { Database, Json } from "../db/database.types";
import type { Session } from "../auth/session";
import { AppError, fromDbError } from "../http/errors";
import { getFlags } from "./config.service";
import { semesterExists } from "./semesters.service";

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, locale, theme, grammatical_gender, role, technion_verified_at, current_semester, faculty, faculties, prefs, onboarded_at";

export async function getMe(session: Session): Promise<Me> {
  const [{ data, error }, flags] = await Promise.all([
    session.db.from("profiles").select(PROFILE_COLUMNS).eq("id", session.userId).maybeSingle(),
    getFlags(),
  ]);
  if (error) throw fromDbError(error, "Profile");
  // profiles.id cascades from auth.users, so no row means the account was deleted while
  // this access token was still valid (getClaims checks it offline). Treat it as signed out.
  if (!data) throw new AppError("unauthenticated", "Account no longer exists");
  const prefs = PrefsSchema.safeParse(data.prefs);
  return {
    id: data.id,
    displayName: data.display_name,
    email: session.email,
    avatarUrl: data.avatar_url,
    locale: data.locale === "en" ? "en" : "he",
    theme: data.theme === "light" || data.theme === "dark" ? data.theme : "system",
    grammaticalGender: data.grammatical_gender === "m" || data.grammatical_gender === "f" || data.grammatical_gender === "plural" ? data.grammatical_gender : null,
    role: data.role,
    technionVerified: data.technion_verified_at !== null,
    currentSemester: data.current_semester,
    faculties: readFaculties(data.faculties, data.faculty),
    prefs: prefs.success ? prefs.data : {},
    onboardedAt: data.onboarded_at,
    flags,
  };
}

export async function patchMe(session: Session, patch: PatchMe): Promise<Me> {
  const update: Database["public"]["Tables"]["profiles"]["Update"] = {};
  if (patch.displayName !== undefined) update.display_name = patch.displayName;
  if (patch.locale !== undefined) update.locale = patch.locale;
  if (patch.theme !== undefined) update.theme = patch.theme;
  if (patch.grammaticalGender !== undefined) update.grammatical_gender = patch.grammaticalGender;
  if (patch.currentSemester !== undefined) {
    if (!(await semesterExists(session.db, patch.currentSemester))) {
      throw new AppError("validation_failed", "Unknown semester", { fieldErrors: { currentSemester: ["unknown"] } });
    }
    update.current_semester = patch.currentSemester;
  }
  if (patch.faculties !== undefined) {
    update.faculties = patch.faculties;
    update.faculty = patch.faculties[0];
  }
  if (patch.onboarded) update.onboarded_at = new Date().toISOString();
  if (patch.prefs !== undefined) {
    const current = await getMe(session);
    update.prefs = { ...current.prefs, ...patch.prefs } as NonNullable<Json>;
  }
  if (Object.keys(update).length > 0) {
    const { error } = await session.db.from("profiles").update(update).eq("id", session.userId);
    if (error) throw fromDbError(error, "Profile");
  }
  return getMe(session);
}
