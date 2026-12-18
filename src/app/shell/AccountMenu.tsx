import { LogOut, Settings } from "lucide-react";
import { logout } from "../../state/ownerSession";
import { db } from "../../state/workspace";

export function AccountMenu({
  expanded,
  toggle,
  openSettings,
}: {
  expanded: boolean;
  toggle: () => void;
  openSettings: () => void;
}) {
  return (
    <div className="anchor">
      <button className="avatar" aria-label="Account menu" onClick={toggle}>
        {db.display
          .split(" ")
          .map((x) => x[0])
          .join("")
          .slice(0, 2)
          .toUpperCase()}
      </button>
      {expanded && (
        <div className="popup">
          <div className="profile">
            <b>{db.display}</b>
            <small>{db.email}</small>
          </div>
          <hr />
          <button onClick={openSettings}>
            <Settings />
            Account settings
          </button>
          <button onClick={() => logout()}>
            <LogOut />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
