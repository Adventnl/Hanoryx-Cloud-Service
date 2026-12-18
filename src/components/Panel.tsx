import { ChevronRight, Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode as Node } from "react";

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
