import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import { ONBOARDING_STEPS, type OnboardingStepId } from "@/components/onboarding/steps";

export function generateStaticParams() {
  return ONBOARDING_STEPS.map((step) => ({ step }));
}

/**
 * Onboarding (PRD §5.3 Flow A): language → semester → faculty → tools → method, then
 * the picked tools, "with" the extension (one step) or "without" it (a step each) → courses → done. See steps.ts.
 */
export default function OnboardingPage({ params }: PageProps<"/[locale]/app/onboarding/[step]">) {
  // params are read inside Suspense so navigating between steps stays instant.
  return (
    <Suspense fallback={<div className="mx-auto my-6 h-96 w-full max-w-xl self-start rounded-card bg-surface shadow-md" />}>
      <Step params={params} />
    </Suspense>
  );
}

async function Step({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  if (!(ONBOARDING_STEPS as readonly string[]).includes(step)) notFound();
  return <OnboardingWizard step={step as OnboardingStepId} />;
}
