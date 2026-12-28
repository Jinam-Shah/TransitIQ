"use client";

/**
 * Feedback while something is working (Phase 12b, D-043): on the free API host a search can
 * take seconds, and buttons that looked dead got clicked again (five copies of one trip).
 *
 * SubmitButton  disables itself and shows a spinner while its form's Server Action runs
 * PendingLink   a link that shows a spinner (and an optional label) until the next page arrives
 * LinkSpinner   put inside any <Link>: a small spinner while that link is loading
 */
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

export function SubmitButton({
  children,
  pendingLabel,
  className = "btn",
  ...rest
}: ComponentProps<"button"> & { pendingLabel?: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      {...rest}
      type="submit"
      className={className}
      disabled={pending || rest.disabled}
      aria-busy={pending || undefined}
    >
      {pending ? (
        <>
          <Loader2 size={16} className="animate-spin" aria-hidden />
          {pendingLabel ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}

function PendingLabel({ children, pendingLabel }: { children: ReactNode; pendingLabel?: ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="inline-flex items-center gap-2" aria-busy>
      <Loader2 size={16} className="animate-spin" aria-hidden />
      {pendingLabel ?? children}
    </span>
  ) : (
    <>{children}</>
  );
}

export function PendingLink({
  children,
  pendingLabel,
  ...rest
}: ComponentProps<typeof Link> & { pendingLabel?: ReactNode }) {
  return (
    <Link {...rest}>
      <PendingLabel pendingLabel={pendingLabel}>{children}</PendingLabel>
    </Link>
  );
}

export function LinkSpinner({ size = 12 }: { size?: number }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 size={size} className="animate-spin" aria-label="Loading" /> : null;
}
