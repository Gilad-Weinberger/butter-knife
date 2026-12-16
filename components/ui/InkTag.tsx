export function InkTag({ children, tone = "ink" }: { children: React.ReactNode; tone?: "ink" | "accent" | "sky" }) {
  const cls = tone === "accent" ? "bg-accent-soft text-accent-ink" : tone === "sky" ? "bg-sky text-sky-ink" : "bg-ink text-bg";
  return <span className={`rounded-pill px-1.5 py-px text-[0.625rem] leading-4 font-extrabold tracking-wide uppercase ${cls}`}>{children}</span>;
}
