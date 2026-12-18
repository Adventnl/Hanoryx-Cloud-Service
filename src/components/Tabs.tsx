import { useLayoutEffect, useRef } from "react";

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
