import { Bell } from "lucide-react";
import { Line } from "../../components/Panel";
import { Status } from "../../components/Status";
import { ago } from "../../domain/values";
import { go } from "../../state/navigation";
import { db, save } from "../../state/workspace";

export function Notifications({
  expanded,
  toggle,
  close,
}: {
  expanded: boolean;
  toggle: () => void;
  close: () => void;
}) {
  const unread = db.jobs.some((j) => j.at > db.seen);
  return (
    <div className="anchor">
      <button className="bell" aria-label="Notifications" onClick={toggle}>
        <Bell size={18} />
        {unread && <i />}
      </button>
      {expanded && (
        <div className="popup notifications">
          <div className="panelHead">
            <h2>Notifications</h2>
            <button
              className="link"
              disabled={!unread}
              onClick={() => {
                db.seen = Date.now();
                save();
              }}
            >
              Mark all read
            </button>
          </div>
          {db.jobs.slice(0, 5).map((j) => (
            <Line
              key={j.id}
              title={j.action}
              sub={j.project + " · " + ago(j.at)}
              onClick={() => {
                close();
                go("operations", undefined, j.id);
              }}
            >
              <Status value={j.status} />
            </Line>
          ))}
        </div>
      )}
    </div>
  );
}
