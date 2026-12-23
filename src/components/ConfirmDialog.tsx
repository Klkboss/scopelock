"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button";

/**
 * A modal confirmation built on the native <dialog>: showModal() traps focus, makes the page behind it inert,
 * closes on Escape and returns focus to the button that opened it. Render it only while it should be open.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  /** Called whenever the dialog closes: either button, or Escape. */
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onClose={onClose}
      className="m-auto w-[min(480px,calc(100%-32px))] rounded-lg border border-border bg-surface p-(--space-24) text-ink shadow-card backdrop:bg-ink/40"
    >
      <h2 id="confirm-title" className="font-display text-h2 font-medium">
        {title}
      </h2>
      <div id="confirm-body" className="mt-3 text-body">
        {children}
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {/* The safe choice gets focus first. */}
        <Button variant="secondary" autoFocus onClick={() => ref.current?.close()}>
          {cancelLabel}
        </Button>
        <Button
          variant="dark"
          onClick={() => {
            ref.current?.close(); // returns focus to the opener before the action runs
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
