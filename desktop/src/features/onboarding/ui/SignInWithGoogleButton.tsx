import * as React from "react";

import { cn } from "@/shared/lib/cn";

/**
 * Google-branded "Sign in with Google" control (standard blue button + G mark).
 * Visual only — parents own the click handler / disabled state.
 *
 * Roughly matches Google Identity branding: blue bar, white logo tile, white label.
 * Keep the multicolor G SVG intact; do not recolor brand marks.
 */
export function SignInWithGoogleButton({
  disabled,
  isPending,
  onClick,
  className,
}: {
  disabled?: boolean;
  isPending?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      className={cn(
        // Standard Google blue CTA — slightly rounded, not Buzz chartreuse pill.
        "inline-flex h-11 min-w-[15rem] items-center gap-3 rounded-md bg-[#4285F4] pr-5 pl-1.5 text-base font-medium text-white shadow-sm transition-colors",
        "hover:bg-[#3367D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4]/60 focus-visible:ring-offset-2",
        "disabled:pointer-events-none disabled:opacity-60",
        className,
      )}
      data-testid="sign-in-with-google"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-white">
        <GoogleGMark className="h-5 w-5" />
      </span>
      <span className="flex-1 text-left leading-none">
        {isPending ? "Waiting for Google…" : "Sign in with Google"}
      </span>
    </button>
  );
}

/** Official-style multicolor Google "G" mark (paths from Google brand assets). */
function GoogleGMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={className}
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
        fill="#FFC107"
      />
      <path
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
        fill="#FF3D00"
      />
      <path
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
        fill="#4CAF50"
      />
      <path
        d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
        fill="#1976D2"
      />
    </svg>
  );
}
