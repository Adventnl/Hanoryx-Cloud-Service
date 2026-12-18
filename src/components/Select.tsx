import { ChevronDown } from "lucide-react";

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
