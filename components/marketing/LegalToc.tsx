"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Item {
  id: string;
  title: string;
}

/** The page's contents: a list beside the text on wide screens, a folded card on phones. Marks the section being read. */
export function LegalToc({ title, items }: { title: string; items: Item[] }) {
  const [active, setActive] = useState<string | null>(null);
  const folded = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const sections = items.map((i) => document.getElementById(i.id)).filter((el) => el !== null);
    // A section counts as "being read" while it crosses the upper part of the window.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-10% 0px -75% 0px" },
    );
    for (const s of sections) observer.observe(s);
    return () => observer.disconnect();
  }, [items]);

  const list = (
    <ol className="grid gap-0.5">
      {items.map((item, i) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={() => folded.current?.removeAttribute("open")}
            aria-current={active === item.id ? "location" : undefined}
            className="flex gap-2 rounded-input px-2.5 py-1.5 text-meta text-muted hover:bg-paper hover:text-ink aria-[current=location]:bg-paper aria-[current=location]:font-semibold aria-[current=location]:text-ink"
          >
            <span className="tabular w-4 shrink-0 text-end" aria-hidden>
              {i + 1}
            </span>
            {item.title}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <nav aria-label={title} className="hidden lg:block">
        <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-card bg-surface p-3 shadow-sm">
          <p className="px-2.5 pt-1 pb-2 font-semibold">{title}</p>
          {list}
        </div>
      </nav>
      <details ref={folded} className="group rounded-card bg-surface shadow-sm lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 font-semibold [&::-webkit-details-marker]:hidden">
          {title}
          <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <nav aria-label={title} className="px-2 pb-3">
          {list}
        </nav>
      </details>
    </>
  );
}
