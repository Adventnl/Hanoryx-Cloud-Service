import { advanceOperations } from "../simulation/operationProgress";
import { advanceSessions } from "../simulation/sessionProgress";
import { db, save } from "../state/workspace";

function tick() {
  const operationsChanged = advanceOperations(db);
  const sessionsChanged = advanceSessions(db.projects);
  if (operationsChanged || sessionsChanged) save();
}

export function startSimulation() {
  tick();
  const interval = window.setInterval(tick, 500);
  return () => window.clearInterval(interval);
}
