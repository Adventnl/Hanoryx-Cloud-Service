import {
  destinationView,
  sampleFlight,
  startFlight,
  type Destination,
  type Flight,
} from "./flight";
import type { createGlobe, Pin } from "./globeScene";
import { bindOrbitInput } from "./orbitInput";

export function mountGlobe(
  overlay: HTMLDivElement,
  initial: Destination,
  projectPins: () => Pin[],
  selectProject: (key: string) => void,
) {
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
  let current = initial;
  let view = destinationView(current);
  let flight: Flight | undefined;
  let lastDock: DOMRect | null = null;
  let pins: Pin[] = [];
  let pinSignature = "";
  let frame = 0;
  let spin = 0;
  let lastTime = 0;
  let lock = current.map ? 0 : 1;
  const events = new AbortController();
  const input = bindOrbitInput(canvas, {
    inFlight: () => Boolean(flight),
    distance: () => view.distance,
    pick(x, y) {
      const key = globe?.pick(x, y);
      if (key && pins.some((pin) => pin.key === key)) selectProject(key);
    },
  });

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
    overlay.style.removeProperty("--pin-opacity");
    view = landing ?? destinationView(current);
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
    if (!flight) input.advance(view, now, dt);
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
      const sample = sampleFlight(
        flight,
        now,
        rect,
        map?.getBoundingClientRect(),
      );
      ({ view, x, y, frameHeight, lock } = sample);
      if (sample.target) globe.target(sample.target);
      main.dataset.flight = sample.phase;
      overlay.style.setProperty("--globe-opacity", String(sample.opacity));
      overlay.style.setProperty("--flight-shade", String(sample.shade));
      overlay.style.setProperty("--pin-opacity", String(sample.pinOpacity));
      if (sample.done) finish();
    } else if (rect.width > 0 && rect.height > 0) {
      lastDock = rect;
    }

    if (flight || (map && rect.bottom > 0 && rect.top < innerHeight)) {
      globe.render(
        input.apply(view),
        spin,
        rect,
        x,
        y,
        Math.max(1, frameHeight),
        now / 1000,
        lock,
      );
    }
    if (flight) input.settle(dt);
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

  function change(destination: Destination) {
    if (destination.key === current.key) return;
    const fromDock = !flight && current.map ? lastDock : null;
    const from = input.apply(view);
    const service = !current.map && !destination.map;
    current = destination;
    input.reset();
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
    flight = startFlight(from, destination, fromDock, lock);
    main.dataset.flight = "departure";
    label.textContent = destination.name;
    attach(overlay);
    wake();
  }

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
  const focused = (event: FocusEvent) => {
    if (
      flight &&
      event.target instanceof HTMLElement &&
      event.target.closest(".scene")
    )
      finish();
  };

  canvas.addEventListener("webglcontextlost", lost, { signal: events.signal });
  canvas.addEventListener("webglcontextrestored", restored, {
    signal: events.signal,
  });
  motion.addEventListener("change", sync, { signal: events.signal });
  document.addEventListener("visibilitychange", sync, {
    signal: events.signal,
  });
  main.addEventListener("focusin", focused, { signal: events.signal });
  wake();
  return {
    change,
    dispose() {
      disposed = true;
      events.abort();
      input.dispose();
      cancelAnimationFrame(frame);
      finish();
      canvas.remove();
      globe?.dispose();
    },
  };
}
