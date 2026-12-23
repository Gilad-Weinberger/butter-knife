import { Suspense } from "react";
import { RequestPage } from "@/components/feedback/RequestPage";

/** One feature request and its comments. Data loads on the client from /api/v1 (404 unless it is published). */
export default function Page({ params }: PageProps<"/[locale]/app/feedback/[id]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 w-full max-w-5xl self-start rounded-card bg-surface shadow-sm" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestPage id={id} />;
}
