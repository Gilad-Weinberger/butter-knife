import Link from "next/link";
import type { ReactNode } from "react";

const TOKEN = /(\*\*.+?\*\*|\[[^\]]+\]\([^)\s]+\)|Cheesefork\+\+)/g;

/** For plain strings: the product name in left-to-right marks, or Hebrew shows it as "++Cheesefork". */
export const isolateName = (text: string) => text.replaceAll("Cheesefork++", "\u2066Cheesefork++\u2069");

/** The legal texts' small markup (content/legal/types.ts): **bold**, [links](…), and the product name kept left-to-right. */
export function rich(text: string): ReactNode {
  return text.split(TOKEN).map((part, i) => {
    if (part === "Cheesefork++") {
      return (
        <bdi key={i} dir="ltr">
          {part}
        </bdi>
      );
    }
    if (part.startsWith("**")) return <strong key={i} className="font-semibold text-ink">{rich(part.slice(2, -2))}</strong>;
    const link = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
    if (!link) return part;
    const [, label, href] = link as unknown as [string, string, string];
    const cls = "font-semibold text-ink underline underline-offset-2 hover:opacity-80";
    if (href.startsWith("https://")) {
      return (
        <a key={i} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {label}
        </a>
      );
    }
    if (href.startsWith("#")) {
      return (
        <a key={i} href={href} className={cls}>
          {label}
        </a>
      );
    }
    return (
      <Link key={i} href={href} className={cls}>
        {label}
      </Link>
    );
  });
}
