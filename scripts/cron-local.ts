/**
 * Local stand-in for pg_cron (ADR-0003): calls POST /api/cron/ingest every 30 s.
 * Usage: npm run cron:local  (reads CRON_SECRET and NEXT_PUBLIC_APP_URL from .env.local)
 */
process.loadEnvFile(".env.local");
const base = process.env.CRON_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET is missing in .env.local");
  process.exit(1);
}
const EVERY_MS = Number(process.env.CRON_EVERY_MS ?? 30_000);

async function tick(): Promise<void> {
  try {
    const res = await fetch(`${base}/api/cron/ingest`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
    const body = await res.text();
    console.log(new Date().toISOString(), res.status, body.slice(0, 300));
  } catch (e) {
    console.error(new Date().toISOString(), "cron tick failed:", e instanceof Error ? e.message : e);
  }
}

void tick();
setInterval(() => void tick(), EVERY_MS);
