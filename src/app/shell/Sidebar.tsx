import { ChevronRight, Server, Settings, X } from "lucide-react";
import { Brand } from "../../components/Brand";
import { Button } from "../../components/Button";
import type { Project } from "../../domain/types";
import { db, demoMode } from "../../state/workspace";
import { nav, liveLink } from "../navigation";

export function Sidebar({
  p,
  page,
  navigate,
  closeMenu,
}: {
  p?: Project;
  page: string;
  navigate: (page: string, project?: Project) => void;
  closeMenu: () => void;
}) {
  const bridge = !!p?.bridge;
  const mail = bridge || p?.workload === "stalwart" || p?.workload === "mail";
  return (
    <aside>
      <div className="sideTop">
        <button onClick={() => navigate("overview")}>
          <Brand />
        </button>
        <Button
          className="mobile ghost"
          aria-label="Close menu"
          icon={X}
          onClick={closeMenu}
        />
      </div>
      <nav>
        {nav.map(([group, all]) => {
          const items = all.filter(
            ([k]) =>
              demoMode || liveLink(k, mail, bridge, p?.workload === "worker"),
          );
          return items.length ? (
            <div className="group" key={group}>
              {group && <div className="groupName">{group}</div>}
              {items.map(([key, name, Icon]) => (
                <a
                  href={
                    "#/" +
                    (key === "projects" ? "all" : p?.id || "all") +
                    "/" +
                    key
                  }
                  key={key}
                  aria-current={
                    page === key || (page === "rest" && key === "database")
                      ? "page"
                      : undefined
                  }
                  onClick={closeMenu}
                >
                  <Icon />
                  {!demoMode && key === "logs" ? "Observability" : name}
                  {key === "projects" && (
                    <span className="navCount">
                      {db.projects.filter((x) => !x.archived).length}
                    </span>
                  )}
                  {key === "operations" &&
                    db.jobs.some((j) => j.status === "Running") && (
                      <i className="busy" />
                    )}
                </a>
              ))}
            </div>
          ) : null;
        })}
      </nav>
      <div className="sideBottom">
        <button
          aria-current={page === "settings" ? "page" : undefined}
          onClick={() => navigate("settings", p)}
        >
          <Settings />
          Settings
        </button>
        <button className="host" onClick={() => navigate("host")}>
          <span>
            <Server />
          </span>
          <span className="grow">
            hanoryx-server
            {demoMode && (
              <small>
                <i /> Online
              </small>
            )}
          </span>
          <ChevronRight size={15} />
        </button>
      </div>
    </aside>
  );
}
