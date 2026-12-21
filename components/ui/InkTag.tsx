/** `caseless`: keep the text's own case (a domain such as "grades.cs" reads wrong in capitals). */
export function InkTag({ children, tone = "ink", caseless = false }: { children: React.ReactNode; tone?: "ink" | "accent" | "sky"; caseless?: boolean }) {
  const cls = tone === "accent" ? "bg-accent-soft text-accent-ink" : tone === "sky" ? "bg-sky text-sky-ink" : "bg-ink text-bg";
  // dir="auto": a Latin label such as "GR++" keeps its trailing "++" in place inside RTL text.
  return <span dir="auto" className={`rounded-pill px-1.5 py-px text-[0.625rem] leading-4 font-extrabold tracking-wide ${caseless ? "" : "uppercase"} ${cls}`}>{children}</span>;
}
