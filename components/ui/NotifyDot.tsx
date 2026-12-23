/** The red "something new" dot on a header control. `label` says it to screen readers. */
export function NotifyDot({ label }: { label: string }) {
  return (
    <span data-notify-dot className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-notify ring-2 ring-surface">
      <span className="sr-only">{label}</span>
    </span>
  );
}
