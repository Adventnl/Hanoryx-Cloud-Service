import { Button } from "../../components/Button";
import { Status } from "../../components/Status";
import { ago } from "../../domain/values";
import { db, save } from "../../state/workspace";

export function ProviderNotice() {
  if (db.staleSince <= 0) return null;
  return (
    <div className="notice" role="status">
      <Status value="Stale data" /> Provider updates paused ·{" "}
      {ago(db.staleSince)}{" "}
      <Button
        onClick={() => {
          db.staleSince = 0;
          save("Provider status refreshed");
        }}
      >
        Reconnect
      </Button>
    </div>
  );
}
