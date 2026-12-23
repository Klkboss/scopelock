"use client";

import { useRef, useState, type FormEvent } from "react";
import { LABELS, type Label as LabelId } from "@/lib/types";
import { dimensionTitle, type UiFinding } from "@/ui/text";
import { Button } from "./Button";
import { LABEL_WORD, Label } from "./Label";

function Tag({ children }: { children: string }) {
  return <span className="rounded-pill bg-surface-sunken px-2 py-0.5 text-small font-medium text-body">{children}</span>;
}

/**
 * One finding. Clicking it selects it (and highlights its words in the request).
 * Relabel and Edit open an inline editor; edited findings are marked "Edited by you".
 */
export function FindingRow({
  finding,
  selected,
  onSelect,
  onSave,
}: {
  finding: UiFinding;
  selected: boolean;
  onSelect: () => void;
  onSave: (label: LabelId, value: string) => void;
}) {
  const [editing, setEditing] = useState<"label" | "value" | null>(null);
  const [label, setLabel] = useState(finding.label);
  const [value, setValue] = useState(finding.value);
  const rowButton = useRef<HTMLButtonElement>(null);
  const fieldId = `finding-${finding.id}`;
  const showQuote = finding.label !== "missing" && finding.quote;

  function open(what: "label" | "value") {
    setLabel(finding.label);
    setValue(finding.value);
    setEditing(what);
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    onSave(label, value.trim());
    close();
  }

  function close() {
    setEditing(null);
    rowButton.current?.focus();
  }

  return (
    <li id={fieldId} className={`scroll-mt-4 rounded-sm ${selected ? "bg-accent-soft" : ""}`}>
      <div className="flex items-start gap-1 pr-2">
        <button
          ref={rowButton}
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-sm p-3 text-left hover:bg-accent-soft/60"
        >
          <Label label={finding.label} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-small font-medium text-muted">{dimensionTitle(finding.dimension)}</span>
            <span className="text-base text-ink">{finding.value}</span>
            {showQuote && <span className="text-base text-body italic">“{finding.quote}”</span>}
            {(finding.edited || finding.origin) && (
              <span className="mt-1 flex flex-wrap gap-2">
                {finding.origin === "call" && <Tag>From a call</Tag>}
                {finding.origin === "message" && <Tag>From a later message</Tag>}
                {finding.edited && <Tag>Edited by you</Tag>}
              </span>
            )}
          </span>
        </button>
        {selected && !editing && (
          <div className="flex shrink-0 self-center">
            <Button variant="ghost" onClick={() => open("label")} aria-label={`Relabel ${dimensionTitle(finding.dimension)}`}>
              Relabel
            </Button>
            <Button variant="ghost" onClick={() => open("value")} aria-label={`Edit ${dimensionTitle(finding.dimension)}`}>
              Edit
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <form onSubmit={save} className="flex flex-col gap-3 px-3 pb-3" aria-label={`Edit finding: ${dimensionTitle(finding.dimension)}`}>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={`${fieldId}-label`} className="text-small font-medium text-muted">
              Label
            </label>
            <select
              id={`${fieldId}-label`}
              autoFocus={editing === "label"}
              value={label}
              onChange={(e) => setLabel(e.target.value as LabelId)}
              className="rounded-sm border border-missing-border bg-surface px-2 py-1.5 text-base"
            >
              {LABELS.map((l) => (
                <option key={l} value={l}>
                  {LABEL_WORD[l]}
                </option>
              ))}
            </select>
          </div>
          <label htmlFor={`${fieldId}-value`} className="text-small font-medium text-muted">
            What it says
          </label>
          <textarea
            id={`${fieldId}-value`}
            autoFocus={editing === "value"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={2}
            className="rounded-sm border border-missing-border bg-surface px-3 py-2 text-base"
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={!value.trim()}>
              Save
            </Button>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
