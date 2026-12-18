export function data(seed: number, previous: boolean) {
  let state = seed + 231 + (previous ? 27493 : 0);
  const rand = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  const anchors = previous
    ? [
        22, 27, 23, 31, 30, 29, 22, 20, 24, 32, 30, 44, 39, 31, 34, 32, 33, 45,
        47, 45, 37, 38, 49, 46, 43,
      ]
    : [
        21, 26, 23, 33, 29, 19, 18, 27, 26, 36, 42, 60, 48, 53, 38, 34, 47, 45,
        56, 74, 61, 52, 57, 49, 62,
      ];
  let noise = 0;
  return Array.from({ length: 289 }, (_, i) => {
    const k = Math.floor(i / 12),
      r = (i % 12) / 12;
    noise = noise * 0.52 + (rand() - 0.5) * 12;
    const y =
      anchors[k] * (1 - r) +
      (anchors[k + 1] || 0) * r +
      noise +
      Math.sin(i * 0.59) * 2.8 +
      (rand() > 0.93 ? rand() * 15 : 0);
    return Math.min(98, Math.max(5, y));
  });
}
