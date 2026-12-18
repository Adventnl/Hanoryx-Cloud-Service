export const orbitDistance = 3.85;

export const landingDistance = 1.27;

export function coordinates(key: string) {
  let hash = 2166136261;
  for (const character of key)
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return {
    yaw: ((hash >>> 0) / 4294967296) * Math.PI * 2,
    pitch: 0.72 * Math.sin(hash * 0.00001),
  };
}
