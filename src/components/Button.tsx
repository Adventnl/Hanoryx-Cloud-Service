import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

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
