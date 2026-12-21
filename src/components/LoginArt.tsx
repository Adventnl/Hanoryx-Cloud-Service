import { Brand } from "./Brand";

export function LoginArt() {
  return (
    <div className="loginArt">
      <Brand />
      <svg aria-hidden="true" viewBox="0 0 700 800" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: 54 }, (_, i) => (
          <path
            key={i}
            d={
              "M-50 " +
              (690 + i * 8) +
              "L230 " +
              (410 + i * 8) +
              "H375L800 " +
              (-15 + i * 8)
            }
            stroke="currentColor"
            strokeOpacity={0.2 + i * 0.011}
            strokeWidth={1 + i * 0.044}
            fill="none"
          />
        ))}
      </svg>
    </div>
  );
}
