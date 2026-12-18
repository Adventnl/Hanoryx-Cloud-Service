import { useLayoutEffect, useRef } from "react";
import type { createGlobe, Pin } from "./globeScene";
import {
  coordinates,
  landingDistance,
  orbitDistance,
} from "./globeCoordinates";
import { db, go } from "./store";

type View = { yaw: number; pitch: number; distance: number };
type Destination = { key: string; name: string; map: boolean };
type Flight = {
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
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const turn = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a));

function projectPins(): Pin[] {
  return db.projects
    .filter((p) => !p.archived)
    .slice(0, 6)
    .map((p) => ({ key: "overview/" + p.id, name: p.name }));
}

export function ProjectGlobe({ page, pid }: { page: string; pid: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const change = useRef<(destination: Destination) => void>(() => {});
  const project = db.projects.find((p) => p.id === pid);
  const initial = useRef<Destination>({
    key: page + "/" + pid,
    name:
      page === "overview" && project
        ? project.name
        : document.title.split(" · ")[0],
    map: page === "overview" && pid === "all",
  });

  useLayoutEffect(() => {
    const overlay = stage.current!;
    const main = overlay.closest("main")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = document.createElement("canvas");
    canvas.className = "globeCanvas";
    const label = overlay.querySelector("span")!;
    const dock = () => main.querySelector<HTMLElement>("[data-globe-dock]");
    let globe: ReturnType<typeof createGlobe> | undefined;
    let unavailable = false;
    let disposed = false;
    let loading = false;
    let current = initial.current;
    let view: View = current.map
      ? { ...orbit }
      : { ...coordinates(current.key), distance: landingDistance };
    let flight: Flight | undefined;
    let lastDock: DOMRect | null = null;
    let pins: Pin[] = [];
    let pinSignature = "";
    let frame = 0;
    let spin = 0;
    let velocity = 0;
    let resume = 0;
    let zoom = orbitDistance;
    let lastMove = 0;
    let lastTime = 0;
    let yawOffset = 0;
    let pitchOffset = 0;
    let lock = current.map ? 0 : 1;
    let pointer:
      { id: number; x: number; y: number; travel: number } | undefined;

    function attach(parent: HTMLElement) {
      if (canvas.parentElement !== parent) parent.prepend(canvas);
      canvas.tabIndex = parent === overlay ? -1 : 0;
      if (parent === overlay) {
        canvas.removeAttribute("aria-label");
      } else {
        canvas.setAttribute(
          "aria-label",
          "Project globe. Arrow keys rotate. Plus and minus zoom.",
        );
      }
    }

    function finish() {
      const landing = flight?.to;
      flight = undefined;
      delete main.dataset.flight;
      overlay.style.removeProperty("--globe-opacity");
      overlay.style.removeProperty("--flight-shade");
      view =
        landing ??
        (current.map
          ? { ...orbit }
          : { ...coordinates(current.key), distance: landingDistance });
      lock = current.map ? 0 : 1;
      const map = current.map && dock();
      if (map && globe && !motion.matches && !unavailable) attach(map);
      else canvas.remove();
    }

    function render(now: number) {
      frame = 0;
      if (motion.matches || document.hidden) {
        finish();
        return;
      }
      if (!globe || unavailable) return;
      const map = current.map ? dock() : null;
      if (!flight && !map) return;
      const dt = Math.min(0.05, (now - (lastTime || now)) / 1000);
      lastTime = now;
      spin += dt * 0.19;
      if (!flight) {
        view.distance = mix(view.distance, zoom, 1 - Math.exp(-dt * 10));
        if (!pointer) {
          velocity = mix(
            velocity,
            now > resume ? -0.22 : 0,
            1 - Math.exp(-dt * 4),
          );
          view.yaw += velocity * dt;
        }
      }
      const projects = projectPins();
      const signature = projects.map((p) => p.key + "/" + p.name).join("|");
      if (signature !== pinSignature) {
        pinSignature = signature;
        pins = projects;
        globe.setPins(pins);
      }

      const parent = flight ? overlay : map!;
      if (canvas.parentElement !== parent) attach(parent);
      const rect = parent.getBoundingClientRect();
      let x = rect.width / 2;
      let y = rect.height / 2;
      let frameHeight = rect.height;
      if (flight) {
        const { start, from, to, fromDock, destination } = flight;
        const elapsed = (now - start) * 1.48;
        const retreat = ease(elapsed / 420);
        const sweep = ease((elapsed - 180) / 920);
        const descent = ease((elapsed - 950) / 650);
        const done = destination.map ? elapsed >= 1280 : elapsed >= 2180;
        view = {
          yaw: mix(from.yaw, to.yaw, sweep),
          pitch: mix(from.pitch, to.pitch, sweep),
          distance: mix(
            mix(from.distance, orbitDistance, retreat),
            to.distance,
            descent,
          ),
        };
        const mapRect = map?.getBoundingClientRect();
        const edge = fromDock || mapRect;
        if (edge && edge.height > 0) {
          const blend = fromDock ? retreat : 1 - ease((elapsed - 700) / 580);
          x = mix(edge.left + edge.width / 2 - rect.left, x, blend);
          y = mix(edge.top + edge.height / 2 - rect.top, y, blend);
          frameHeight = mix(edge.height, frameHeight, blend);
        }
        const reveal = ease((elapsed - 1260) / 670);
        if (elapsed >= 420) globe.target(destination.key);
        lock =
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
        main.dataset.flight =
          destination.map && elapsed >= 950 ? "return" : phase;
        overlay.style.setProperty(
          "--globe-opacity",
          String((destination.map ? ease(elapsed / 320) : 1) * (1 - reveal)),
        );
        overlay.style.setProperty(
          "--flight-shade",
          String(
            (fromDock ? retreat : 1) *
              (destination.map ? 1 - ease((elapsed - 930) / 350) : 1 - reveal),
          ),
        );
        overlay.style.setProperty(
          "--pin-opacity",
          destination.map
            ? "0"
            : String(ease((elapsed - 1000) / 130) * (1 - descent)),
        );
        if (done) finish();
      } else if (rect.width > 0 && rect.height > 0) {
        lastDock = rect;
      }

      if (flight || (map && rect.bottom > 0 && rect.top < innerHeight)) {
        globe.render(
          {
            yaw: view.yaw + yawOffset,
            pitch: Math.max(-1.35, Math.min(1.35, view.pitch + pitchOffset)),
            distance: view.distance,
          },
          spin,
          rect,
          x,
          y,
          Math.max(1, frameHeight),
          now / 1000,
          lock,
        );
      }
      if (flight && !pointer) {
        yawOffset *= Math.exp(-dt * 9);
        pitchOffset *= Math.exp(-dt * 9);
      }
      if (flight || current.map) frame = requestAnimationFrame(render);
    }

    function wake() {
      if (motion.matches || document.hidden || unavailable || frame) return;
      if (!globe) {
        if (!loading) {
          loading = true;
          void import("./globeScene")
            .then(({ createGlobe }) => {
              loading = false;
              if (disposed || motion.matches || document.hidden) return;
              globe = createGlobe(canvas);
              globe.target(current.key);
              wake();
            })
            .catch(() => {
              unavailable = true;
            });
        }
        return;
      }
      if (flight || current.map) frame = requestAnimationFrame(render);
    }

    change.current = (destination) => {
      if (destination.key === current.key) return;
      const fromDock = !flight && current.map ? lastDock : null;
      const from = {
        ...view,
        yaw: view.yaw + yawOffset,
        pitch: Math.max(-1.35, Math.min(1.35, view.pitch + pitchOffset)),
      };
      const service = !current.map && !destination.map;
      current = destination;
      velocity = yawOffset = pitchOffset = 0;
      zoom = orbitDistance;
      pointer = undefined;
      if (service) {
        flight = undefined;
        finish();
        globe?.target(destination.key);
        return;
      }
      wake();
      if (!globe || motion.matches || document.hidden || unavailable) {
        finish();
        return;
      }
      const target = destination.map ? orbit : coordinates(destination.key);
      const rotation = turn(from.yaw, target.yaw);
      flight = {
        start: performance.now(),
        from,
        to: {
          yaw: from.yaw + rotation,
          pitch: target.pitch,
          distance: destination.map ? orbitDistance : landingDistance,
        },
        fromDock,
        lock,
        destination,
      };

      main.dataset.flight = "departure";
      label.textContent = destination.name;
      attach(overlay);
      wake();
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      if (motion.matches || document.hidden) finish();
      else wake();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      unavailable = true;
      sync();
      finish();
    };
    const restored = () => {
      unavailable = false;
      pinSignature = "";
      wake();
    };
    const down = (event: PointerEvent) => {
      if (flight || pointer || event.button !== 0) return;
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
      const scale =
        ((view.distance - 1) * 0.78) / Math.max(canvas.clientHeight, 1);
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
      if (pointer.travel < 6 && !flight && event.type === "pointerup") {
        const rect = canvas.getBoundingClientRect();
        const key = globe?.pick(
          (2 * (event.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (event.clientY - rect.top)) / rect.height,
        );
        const picked = pins.find((pin) => pin.key === key);
        const project =
          picked && db.projects.find((p) => picked.key === "overview/" + p.id);
        if (project) go("overview", project);
      }
      pointer = undefined;
    };
    const magnify = (delta: number) => {
      zoom = Math.max(2.05, Math.min(4.6, zoom + delta));
    };
    const wheel = (event: WheelEvent) => {
      if (flight || event.ctrlKey || !event.deltaY) return;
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
    const focused = (event: FocusEvent) => {
      if (
        flight &&
        event.target instanceof HTMLElement &&
        event.target.closest(".scene")
      )
        finish();
    };

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("keydown", keydown);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    main.addEventListener("focusin", focused);
    wake();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      finish();
      canvas.remove();
      globe?.dispose();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      main.removeEventListener("focusin", focused);
    };
  }, []);

  useLayoutEffect(() => {
    change.current({
      key: page + "/" + pid,
      name:
        page === "overview" && project
          ? project.name
          : document.title.split(" · ")[0],
      map: page === "overview" && pid === "all",
    });
  }, [page, pid, project]);

  return (
    <div className="globeFlight" ref={stage} aria-hidden="true">
      <span />
    </div>
  );
}
