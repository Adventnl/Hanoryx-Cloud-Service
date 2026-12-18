import { CalendarDays, ChevronDown } from "lucide-react";

export const ranges = [
  "Last hour",
  "Last 24 hours",
  "Last 7 days",
  "Last 30 days",
];

export function Range({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="range btn">
      <CalendarDays size={16} />
      <span>{ranges[value]}</span>
      <b>{["1h", "24h", "7d", "30d"][value]}</b>
      <ChevronDown size={14} />
      <select
        value={value}
        aria-label="Time range"
        onChange={(e) => onChange(+e.target.value)}
      >
        {ranges.map((x, i) => (
          <option key={x} value={i}>
            {x}
          </option>
        ))}
      </select>
    </label>
  );
}
