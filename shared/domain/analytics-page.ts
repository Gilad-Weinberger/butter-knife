import type { AnalyticsPage } from "../contracts/analytics";

/** The page's name for the usage counts, or null when it isn't counted. Ids never leave this function. */
export function analyticsPage(pathname: string): { page: AnalyticsPage; step?: string } | null {
  const [app, section, id, ...rest] = pathname.split("/").filter(Boolean);
  if (app !== "app" || rest.length > 0) return null;
  if (!section) return { page: "calendar" };
  if (section === "onboarding") return id && /^[a-z]{2,20}$/.test(id) ? { page: "onboarding", step: id } : null;
  if (section === "a") return id ? { page: "assignment" } : null;
  if (section === "t") return id ? { page: "task" } : null;
  if (section === "feedback") return { page: id ? "feature_request" : "feedback" };
  if (id) return null;
  return section === "settings" || section === "extension" ? { page: section } : null;
}
