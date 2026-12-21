import { X } from "lucide-react";
import type { ReactNode as Node } from "react";
import { useEffect, useRef, useState } from "react";
import { externalVersion } from "../../state/workspace";
import { Button } from "../Button";
import { Info } from "../Panel";
import { close, getDialog, type Modal, show, type Values } from "./dialogState";

function Dialog({ modal: m }: { modal: Modal }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opened = useRef(externalVersion);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [v, set] = useState<Values>(() =>
    Object.fromEntries(
      (m.fields || []).map((f) => [f.label, f.value ?? f.options?.[0] ?? ""]),
    ),
  );
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    (el.querySelector("input,textarea,select") as HTMLElement)?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      onKeyDown={(e) => {
        if (m.fields || !["ArrowUp", "ArrowDown", "Enter"].includes(e.key))
          return;
        const buttons = Array.from(
          ref.current?.querySelectorAll<HTMLButtonElement>("button.line") ?? [],
        );
        if (!buttons.length) return;
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "Enter") {
          if (document.activeElement?.tagName === "INPUT") {
            e.preventDefault();
            buttons[0].click();
          }
          return;
        }
        e.preventDefault();
        if (i === 0 && e.key === "ArrowUp")
          ref.current?.querySelector("input")?.focus();
        else
          buttons[
            (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
              buttons.length
          ].focus();
      }}
      ref={ref}
      aria-labelledby="dialog-title"
      className={m.wide ? "wide" : ""}
      onCancel={(event) => {
        if (submitting.current) event.preventDefault();
        else close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !submitting.current) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!m.run) {
            ref.current
              ?.querySelector<HTMLButtonElement>(".line.clickable")
              ?.click();
            return;
          }
          if (opened.current !== externalVersion) {
            setError("Workspace updated in another tab. Reopen this action.");
            return;
          }
          if (submitting.current) return;
          try {
            const response = m.run(v);
            if (response instanceof Promise) {
              submitting.current = true;
              setPending(true);
            }
            const result = await response;
            if (result) setError(result);
            else if (getDialog()?.modal === m) close();
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Action failed. Try again.",
            );
          } finally {
            submitting.current = false;
            setPending(false);
          }
        }}
      >
        <div className="panelHead">
          <h2 id="dialog-title">{m.title}</h2>
          <Button
            icon={X}
            aria-label="Close"
            className="ghost"
            onClick={close}
            disabled={pending}
          />
        </div>
        <div className="form">
          {m.fields?.map((f) => {
            const props = {
              "aria-label": f.label,
              value: v[f.label],
              required: !f.optional,
              disabled: pending,
              onChange: (e: { target: { value: string } }) => {
                set({ ...v, [f.label]: e.target.value });
                setError("");
              },
            };
            return (
              <label key={f.label}>
                {f.label}
                {f.options ? (
                  <select {...props}>
                    {f.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea {...props} rows={5} />
                ) : (
                  <input
                    {...props}
                    autoComplete="off"
                    readOnly={f.readonly}
                    min={f.min}
                    max={f.max}
                    pattern={f.pattern}
                    placeholder={f.placeholder}
                    type={f.type || "text"}
                    maxLength={250}
                  />
                )}
                {f.hint && <small>{f.hint}</small>}
              </label>
            );
          })}
          {typeof m.body === "function" ? m.body(v) : m.body}
          {error && <div role="alert">{error}</div>}
        </div>
        {m.run && (
          <footer>
            <Button onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button primary danger={m.danger} disabled={pending} type="submit">
              {m.submit || "Save"}
            </Button>
          </footer>
        )}
      </form>
    </dialog>
  );
}

export function Overlay() {
  const dialog = getDialog();
  return dialog ? <Dialog key={dialog.key} modal={dialog.modal} /> : null;
}

export function inspect(title: string, rows: Record<string, Node>) {
  show({ title, body: <Info rows={rows} /> });
}
