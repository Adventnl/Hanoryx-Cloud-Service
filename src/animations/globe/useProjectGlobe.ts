import { useLayoutEffect, useRef } from "react";
import { go } from "../../state/navigation";
import { db } from "../../state/workspace";
import type { Destination } from "./flight";
import { mountGlobe } from "./globeController";
import type { Pin } from "./globeScene";

function projectPins(): Pin[] {
  return db.projects
    .filter((p) => !p.archived)
    .slice(0, 6)
    .map((p) => ({ key: "overview/" + p.id, name: p.name }));
}

function selectProject(key: string) {
  const project = db.projects.find((p) => key === "overview/" + p.id);
  if (project) go("overview", project);
}

export function useProjectGlobe(destination: Destination) {
  const stage = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof mountGlobe> | null>(null);
  const initial = useRef(destination);
  useLayoutEffect(() => {
    const globe = mountGlobe(
      stage.current!,
      initial.current,
      projectPins,
      selectProject,
    );
    controller.current = globe;
    return () => {
      controller.current = null;
      globe.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    controller.current?.change(destination);
  }, [destination]);
  return stage;
}
