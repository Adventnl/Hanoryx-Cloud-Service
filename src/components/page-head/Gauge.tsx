import { useState } from "react";
import { readings } from "./readings";

export function Gauge() {
  const [index, select] = useState(0);
  const options = readings();
  const { label, value, detail } = options[index % options.length];
  return (
    <button
      className="gauge"
      type="button"
      title={detail + " · Show next metric"}
      aria-label={
        label +
        " " +
        (value === null ? "unavailable" : value + "%") +
        ", " +
        detail +
        ". Show next metric"
      }
      onClick={() => select((index + 1) % options.length)}
      onPointerMove={(e) => {
        const el = e.currentTarget,
          box = el.getBoundingClientRect();
        el.style.setProperty(
          "--tilt",
          ((e.clientX - box.left) / box.width - 0.5) * 42 + "deg",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty("--tilt")}
    >
      <span className="vessel" aria-hidden="true">
        <span
          className="water"
          style={{
            top: !value ? "125%" : value === 100 ? "-20%" : 100 - value + "%",
          }}
        >
          <i />
          <i />
          <i />
        </span>
      </span>
      <span>
        <strong>{value === null ? "—" : value + "%"}</strong>
        {label}
      </span>
    </button>
  );
}
