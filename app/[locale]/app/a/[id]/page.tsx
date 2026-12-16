import { Suspense } from "react";
import { ItemPage } from "@/components/item/ItemPage";

/** Full assignment page. Data loads on the client from /api/v1 (404 unless it's yours). */
export default function Page({ params }: PageProps<"/[locale]/app/a/[id]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 w-full max-w-3xl self-start rounded-card bg-surface shadow-sm" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItemPage kind="assignment" id={id} />;
}
