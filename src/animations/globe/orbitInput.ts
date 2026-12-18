import { orbitDistance } from "./coordinates";
import { mix, type View } from "./flight";

export function bindOrbitInput(
  canvas: HTMLCanvasElement,
  {
    inFlight,
    distance,
    pick,
  }: {
    inFlight: () => boolean;
    distance: () => number;
    pick: (x: number, y: number) => void;
  },
) {
  const events = new AbortController();
  let velocity = 0;
  let resume = 0;
  let zoom = orbitDistance;
  let lastMove = 0;
  let yawOffset = 0;
  let pitchOffset = 0;
  let pointer: { id: number; x: number; y: number; travel: number } | undefined;

  const down = (event: PointerEvent) => {
    if (inFlight() || pointer || event.button !== 0) return;
    velocity = 0;
    lastMove = performance.now();
    pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      travel: 0,
    };
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.travel += Math.hypot(dx, dy);
    const scale = ((distance() - 1) * 0.78) / Math.max(canvas.clientHeight, 1);
    const now = performance.now();
    velocity = Math.max(
      -3,
      Math.min(3, (-dx * scale * 1000) / Math.max(8, now - lastMove)),
    );
    lastMove = now;
    yawOffset -= dx * scale;
    pitchOffset = Math.max(-1.2, Math.min(1.2, pitchOffset + dy * scale));
  };
  const up = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    resume = performance.now() + 1800;
    if (performance.now() - lastMove > 80 || pointer.travel < 6) velocity = 0;
    if (pointer.travel < 6 && !inFlight() && event.type === "pointerup") {
      const rect = canvas.getBoundingClientRect();
      pick(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      );
    }
    pointer = undefined;
  };
  const magnify = (delta: number) => {
    zoom = Math.max(2.05, Math.min(4.6, zoom + delta));
  };
  const wheel = (event: WheelEvent) => {
    if (inFlight() || event.ctrlKey || !event.deltaY) return;
    const previous = zoom;
    magnify(
      Math.sign(event.deltaY) *
        Math.min(
          0.42,
          Math.abs(event.deltaY) * (event.deltaMode ? 0.12 : 0.004),
        ),
    );
    if (zoom !== previous) event.preventDefault();
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) return;
    if (["+", "=", "-"].includes(event.key)) {
      event.preventDefault();
      magnify(event.key === "-" ? 0.35 : -0.35);
      return;
    }
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [0.18, 0],
      ArrowRight: [-0.18, 0],
      ArrowUp: [0, 0.12],
      ArrowDown: [0, -0.12],
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    velocity = 0;
    resume = performance.now() + 1800;
    yawOffset += step[0];
    pitchOffset = Math.max(-1.2, Math.min(1.2, pitchOffset + step[1]));
  };
  canvas.addEventListener("pointerdown", down, { signal: events.signal });
  canvas.addEventListener("pointermove", move, { signal: events.signal });
  canvas.addEventListener("pointerup", up, { signal: events.signal });
  canvas.addEventListener("pointercancel", up, { signal: events.signal });
  canvas.addEventListener("lostpointercapture", up, { signal: events.signal });
  canvas.addEventListener("wheel", wheel, {
    passive: false,
    signal: events.signal,
  });
  canvas.addEventListener("keydown", keydown, { signal: events.signal });

  return {
    advance(view: View, now: number, dt: number) {
      view.distance = mix(view.distance, zoom, 1 - Math.exp(-dt * 10));
      if (!pointer) {
        velocity = mix(
          velocity,
          now > resume ? -0.22 : 0,
          1 - Math.exp(-dt * 4),
        );
        view.yaw += velocity * dt;
      }
    },
    apply(view: View): View {
      return {
        yaw: view.yaw + yawOffset,
        pitch: Math.max(-1.35, Math.min(1.35, view.pitch + pitchOffset)),
        distance: view.distance,
      };
    },
    settle(dt: number) {
      if (pointer) return;
      yawOffset *= Math.exp(-dt * 9);
      pitchOffset *= Math.exp(-dt * 9);
    },
    reset() {
      velocity = yawOffset = pitchOffset = 0;
      zoom = orbitDistance;
      pointer = undefined;
    },
    dispose: () => events.abort(),
  };
}
