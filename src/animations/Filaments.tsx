import { route } from "../state/navigation";

const layers = Array.from({ length: 19 }, (_, i) => i - 9);

export function Filaments() {
  const { page } = route();
  const stack = ["database", "storage", "files", "host", "secrets"].includes(
    page,
  );
  const braid = [
    "networking",
    "auth",
    "repository",
    "deployments",
    "rest",
  ].includes(page);
  return (
    <div
      className="filaments"
      aria-hidden="true"
      onPointerMove={(e) => {
        const el = e.currentTarget,
          rect = el.getBoundingClientRect();
        el.style.setProperty(
          "--bend",
          ((e.clientY - rect.top) / rect.height - 0.5) * 36 + "px",
        );
        el.style.setProperty(
          "--pivot",
          ((e.clientX - rect.left) / rect.width) * 100 + "%",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.removeAttribute("style")}
    >
      <svg viewBox="0 -40 360 80" preserveAspectRatio="none">
        {layers.map((i) => {
          const k = i * 2.7;
          const d = stack
            ? `M0 0 C80 0 84 ${k} 132 ${k} S222 ${-k} 258 ${-k} S310 0 360 0`
            : braid
              ? `M0 0 Q45 ${k * 2} 90 0 T180 0 T270 0 T360 0`
              : `M0 0 C92 0 96 ${k * 2.4} 180 0 S270 ${k} 360 0`;
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={i < 0 ? "var(--strand, var(--accent-highlight))" : "var(--strand, var(--accent))"}
              strokeWidth={i % 4 ? 0.7 : 1.35}
              style={{ animationDelay: i * 0.18 + "s" }}
            />
          );
        })}
      </svg>
    </div>
  );
}
