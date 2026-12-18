import { Gauge, Filaments } from "./Gauge";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Copy,
  Search,
  X,
  Inbox,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { notify, render, route, db, externalVersion } from "./store";
import type { Project } from "./model";
type Node = ReactNode;
export function Button({
  children,
  icon: Icon,
  primary,
  danger,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className={[
        "btn",
        primary ? "primary" : "",
        danger ? "danger" : "",
        !children ? "icon" : "",
        props.className,
      ].join(" ")}
    >
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}
export function Head({
  title,
  children,
  back,
}: {
  title: string;
  children?: Node;
  back?: () => void;
}) {
  return (
    <div className="head">
      <div className="inline">
        {back && <Button icon={ChevronLeft} aria-label="Back" onClick={back} />}
        <h1>{title}</h1>
        <Gauge />
      </div>
      <Filaments />
      <div className="actions">{children}</div>
    </div>
  );
}
export function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title?: Node;
  action?: Node;
  children: Node;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      {(title || action) && (
        <div className="panelHead">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Line({
  title,
  sub,
  children,
  icon,
  onClick,
}: {
  title: Node;
  sub?: Node;
  children?: Node;
  icon?: Node;
  onClick?: () => void;
}) {
  const content = (
    <>
      {icon}
      <span className="grow">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {children}
      {onClick && <ChevronRight size={16} className="muted" />}
    </>
  );
  return onClick ? (
    <button type="button" className="line clickable" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="line">{content}</div>
  );
}
export function Empty({
  title,
  children,
  icon: Icon = Inbox,
}: {
  title: string;
  children?: Node;
  icon?: LucideIcon;
}) {
  return (
    <div className="empty">
      <Icon size={28} />
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function Status({ value }: { value: string }) {
  const tone = [
    "Active",
    "Running",
    "Healthy",
    "Ready",
    "Completed",
    "Online",
    "Verified",
    "Enabled",
    "Connected",
  ].includes(value)
    ? "green"
    : ["Failed", "Revoked", "Banned", "Error"].includes(value)
      ? "red"
      : [
            "Unknown",
            "Degraded",
            "Interrupted",
            "Awaiting approval",
            "Partially applied",
            "Needs attention",
          ].includes(value)
        ? "amber"
        : "";
  return (
    <span className={"status " + tone}>
      {[
        "Building",
        "Provisioning",
        "Deleting",
        "Canceling",
        "Applying",
      ].includes(value) ? (
        <LoaderCircle className="spin" size={14} />
      ) : (
        <i />
      )}
      {value}
    </span>
  );
}
export function Tabs({
  items,
  value,
  change,
}: {
  items: string[];
  value: string;
  change: (v: string) => void;
}) {
  const tabs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = tabs.current!;
    const selected = bar.querySelector<HTMLElement>(
      "button[aria-pressed=true]",
    );
    if (!selected) return;
    function position() {
      bar.style.setProperty("--start", selected!.offsetLeft + "px");
      bar.style.setProperty("--length", selected!.offsetWidth + "px");
    }
    position();
    const resize = new ResizeObserver(position);
    resize.observe(bar);
    resize.observe(selected);
    return () => resize.disconnect();
  }, [value]);
  return (
    <div className="tabs" ref={tabs}>
      {items.map((x) => (
        <button key={x} aria-pressed={value === x} onClick={() => change(x)}>
          {x}
        </button>
      ))}
    </div>
  );
}
export function Select({
  value,
  items,
  change,
  label,
}: {
  value: string;
  items: string[];
  change: (v: string) => void;
  label: string;
}) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {items.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}
export function Clipboard({ text }: { text: string }) {
  return (
    <Button
      icon={Copy}
      title="Copy"
      aria-label={"Copy " + text}
      className="ghost"
      onClick={() =>
        navigator.clipboard
          ?.writeText(text)
          .then(() => notify("Copied"))
          .catch(() => notify("Copy unavailable. Select the text manually."))
      }
    />
  );
}
export function Info({ rows }: { rows: Record<string, Node> }) {
  return (
    <dl>
      {Object.entries(rows).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function List<T>({
  rows,
  search,
  children,
  placeholder = "Search",
  empty = "No matches",
  filters,
  limit = 12,
}: {
  rows: T[];
  search: (r: T) => string;
  children: (r: T, i: number) => Node;
  placeholder?: string;
  empty?: string;
  filters?: Node;
  limit?: number;
}) {
  const [q, set] = useState(""),
    [page, jump] = useState(0);
  const list = q
    ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase()))
    : rows;
  const end = Math.max(0, Math.ceil(list.length / limit) - 1),
    n = Math.min(end, page);
  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input
            aria-label={placeholder}
            placeholder={placeholder}
            value={q}
            onChange={(e) => {
              set(e.target.value);
              jump(0);
            }}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => set("")}
            >
              <X size={15} />
            </button>
          )}
        </label>
        {filters}
      </div>
      {list.length ? (
        list.slice(n * limit, (n + 1) * limit).map(children)
      ) : (
        <Empty title={q ? "No matches" : empty} />
      )}
      {end > 0 && (
        <div className="pager">
          {n * limit + 1}–{Math.min(list.length, (n + 1) * limit)} of{" "}
          {list.length}
          <Button
            icon={ChevronLeft}
            aria-label="Previous page"
            disabled={!n}
            onClick={() => jump(n - 1)}
          />
          <Button
            icon={ChevronRight}
            aria-label="Next page"
            disabled={n === end}
            onClick={() => jump(n + 1)}
          />
        </div>
      )}
    </>
  );
}
export type Field = {
  label: string;
  value?: string;
  options?: string[];
  type?: string;
  optional?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  pattern?: string;
  hint?: string;
  readonly?: boolean;
};
type Values = Record<string, string>;
type Modal = {
  title: string;
  body?: Node | ((v: Values) => Node);
  fields?: Field[];
  submit?: string;
  danger?: boolean;
  run?: (v: Values) => string | void;
  wide?: boolean;
};
let current: Modal | undefined;
export function close() {
  current = undefined;
  render();
}
export function show(m: Modal) {
  current = m;
  render();
}
export function confirmAction(
  title: string,
  body: Node,
  run: () => void | string,
  submit = "Confirm",
  danger = true,
) {
  show({ title, body, run, submit, danger });
}
export function Dialog() {
  const m = current!,
    ref = useRef<HTMLDialogElement>(null);
  const opened = useRef(externalVersion);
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
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <form
        onSubmit={(e) => {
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
          const result = m.run?.(v);
          if (result) setError(result);
          else if (current === m) close();
        }}
      >
        <div className="panelHead">
          <h2 id="dialog-title">{m.title}</h2>
          <Button
            icon={X}
            aria-label="Close"
            className="ghost"
            onClick={close}
          />
        </div>
        <div className="form">
          {m.fields?.map((f) => {
            const props = {
              "aria-label": f.label,
              value: v[f.label],
              required: !f.optional,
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
            <Button onClick={close}>Cancel</Button>
            <Button primary danger={m.danger} type="submit">
              {m.submit || "Save"}
            </Button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
let last: Modal | undefined,
  version = 0;
export function Overlay() {
  if (current !== last) {
    version++;
    last = current;
  }
  return current ? <Dialog key={version} /> : null;
}
export function chooseProject(action: (p: Project) => void) {
  const { p } = route();
  if (p) return action(p);
  show({
    title: "Select project",
    body: (
      <List
        rows={db.projects.filter((p) => !p.archived)}
        search={(p) => p.name}
        empty="Create a project first"
      >
        {(p) => (
          <Line
            key={p.id}
            title={p.name}
            onClick={() => {
              close();
              action(p);
            }}
          />
        )}
      </List>
    ),
  });
}

export function inspect(title: string, rows: Record<string, Node>) {
  show({ title, body: <Info rows={rows} /> });
}
