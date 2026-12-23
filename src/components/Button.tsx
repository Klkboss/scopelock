"use client";

import { useEffect, useState, type ComponentProps } from "react";

export type ButtonVariant = "primary" | "dark" | "secondary" | "ghost";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-inverse hover:bg-confirmed-fg",
  dark: "bg-ink text-inverse hover:bg-body",
  secondary: "border border-missing-border bg-surface text-ink hover:bg-surface-sunken",
  ghost: "text-accent hover:bg-accent-soft",
};

export function Button({ variant = "primary", className = "", type = "button", ...props }: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-sm px-[18px] py-[10px] text-base font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

/** Copies text to the clipboard and says so, in the button and to screen readers. */
export function CopyButton({
  text,
  label,
  variant = "ghost",
  disabled,
  className,
}: {
  text: string;
  label: string;
  variant?: ButtonVariant;
  disabled?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <Button variant={variant} onClick={copy} disabled={disabled} className={className}>
        {state === "copied" ? "Copied" : label}
      </Button>
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "Copied to the clipboard." : state === "failed" ? "Couldn’t copy. Select the text and copy it yourself." : ""}
      </span>
      {state === "failed" && <span className="text-small text-new-scope-fg">Couldn’t copy. Select the text and copy it yourself.</span>}
    </>
  );
}
