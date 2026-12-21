import type { Project } from "../../domain/types";

const logos = [
  <path
    d="M6 9l10-6 10 6v14l-10 6-10-6zM6 9l10 7 10-7M16 16v13"
    fill="none"
    stroke="white"
    strokeWidth="2"
  />,
  <path d="M3 26 15 5h4l11 21h-6L17 12 9 26zm10 0 4-8 4 8z" />,
  <g stroke="white" strokeWidth="3" strokeLinecap="round">
    <path d="M6 15v6m5-12v16m5-20v17m5-12v16m5-15v7" />
  </g>,
  null,
  <g fill="none" stroke="white" strokeWidth="2">
    {[0, 60, 120].map((x) => (
      <ellipse
        key={x}
        cx="16"
        cy="16"
        rx="12"
        ry="5"
        transform={"rotate(" + x + " 16 16)"}
      />
    ))}
  </g>,
  <path d="m3 12 13-8 13 8-13 8zm0 6 3-2 10 6 10-6 3 2-13 8z" />,
  <path d="M4 24 14 7l4 7 3-5 8 15H4Z" />,
];

export function Logo({ p }: { p: Project }) {
  return p.logo === 3 ? (
    <img className="projectLogo" src="/assets/logo.png" alt="" />
  ) : (
    <svg
      className="projectLogo"
      style={{
        background: [
          "var(--soft)",
          "var(--ink)",
          "var(--storage)",
          "var(--accent)",
          "var(--compute)",
          "var(--accent)",
          "var(--sase)",
        ][p.logo],
      }}
      viewBox="0 0 32 32"
      fill="white"
    >
      {logos[p.logo]}
    </svg>
  );
}
