import { AppShell } from "@/components/shell/AppShell";

/** /app: static shell; data comes from /api/v1 on the client (ADR-0001). */
export default function AppLayout({ children }: LayoutProps<"/[locale]/app">) {
  return <AppShell>{children}</AppShell>;
}
