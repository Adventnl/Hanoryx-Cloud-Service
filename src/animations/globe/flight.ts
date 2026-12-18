import { coordinates, landingDistance, orbitDistance } from "./coordinates";

export type View = { yaw: number; pitch: number; distance: number };

export type Destination = { key: string; name: string; map: boolean };

export type Flight = {
  start: number;
  from: View;
  to: View;
  fromDock: DOMRect | null;
  lock: number;
  destination: Destination;
};

const orbit = { yaw: 0.25, pitch: 0.19, distance: orbitDistance };

const clamp = (n: number) => Math.min(1, Math.max(0, n));

const ease = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const turn = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function destinationView(destination: Destination): View {
  return destination.map
    ? { ...orbit }
    : { ...coordinates(destination.key), distance: landingDistance };
}

export function startFlight(
  from: View,
  destination: Destination,
  fromDock: DOMRect | null,
  lock: number,
): Flight {
  const target = destinationView(destination);
  return {
    start: performance.now(),
    from,
    to: { ...target, yaw: from.yaw + turn(from.yaw, target.yaw) },
    fromDock,
    lock,
    destination,
  };
}

export function sampleFlight(
  flight: Flight,
  now: number,
  rect: DOMRect,
  mapRect?: DOMRect,
) {
  let x = rect.width / 2;
  let y = rect.height / 2;
  let frameHeight = rect.height;
  const { start, from, to, fromDock, destination } = flight;
  const elapsed = (now - start) * 1.48;
  const retreat = ease(elapsed / 420);
  const sweep = ease((elapsed - 180) / 920);
  const descent = ease((elapsed - 950) / 650);
  const done = destination.map ? elapsed >= 1280 : elapsed >= 2180;
  const view = {
    yaw: mix(from.yaw, to.yaw, sweep),
    pitch: mix(from.pitch, to.pitch, sweep),
    distance: mix(
      mix(from.distance, orbitDistance, retreat),
      to.distance,
      descent,
    ),
  };
  const edge = fromDock || mapRect;
  if (edge && edge.height > 0) {
    const blend = fromDock ? retreat : 1 - ease((elapsed - 700) / 580);
    x = mix(edge.left + edge.width / 2 - rect.left, x, blend);
    y = mix(edge.top + edge.height / 2 - rect.top, y, blend);
    frameHeight = mix(edge.height, frameHeight, blend);
  }
  const reveal = ease((elapsed - 1260) / 670);
  const lock =
    elapsed < 420
      ? flight.lock * (1 - retreat)
      : destination.map
        ? 0
        : ease((elapsed - 800) / 300);
  const phase =
    elapsed < 420
      ? "departure"
      : elapsed < 950
        ? "orbit"
        : elapsed < 1350
          ? "approach"
          : "landing";
  return {
    view,
    x,
    y,
    frameHeight,
    done,
    lock,
    phase: destination.map && elapsed >= 950 ? "return" : phase,
    target: elapsed >= 420 ? destination.key : undefined,
    opacity: (destination.map ? ease(elapsed / 320) : 1) * (1 - reveal),
    shade:
      (fromDock ? retreat : 1) *
      (destination.map ? 1 - ease((elapsed - 930) / 350) : 1 - reveal),
    pinOpacity: destination.map
      ? 0
      : ease((elapsed - 1000) / 130) * (1 - descent),
  };
}
