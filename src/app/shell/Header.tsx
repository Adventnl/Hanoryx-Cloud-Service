import { Menu, PanelLeft, Search } from "lucide-react";
import { Button } from "../../components/Button";
import type { Project } from "../../domain/types";
import type { ShellPopup } from "../../hooks/useShellControls";
import { demoMode } from "../../state/workspace";
import { AccountMenu } from "./AccountMenu";
import { Notifications } from "./Notifications";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { command } from "./QuickSearch";

export function Header({
  p,
  page,
  title,
  popup,
  navigate,
  closePopup,
  togglePopup,
  toggleSidebar,
  openMenu,
}: {
  p?: Project;
  page: string;
  title: string;
  popup: ShellPopup | "";
  navigate: (page: string, project?: Project) => void;
  closePopup: () => void;
  togglePopup: (popup: ShellPopup) => void;
  toggleSidebar: () => void;
  openMenu: () => void;
}) {
  const switchProject = (x?: Project) =>
    navigate(
      ["projects", "settings", "host"].includes(page) ? "overview" : page,
      x,
    );
  return (
    <header>
      <Button
        className="desktop ghost"
        icon={PanelLeft}
        aria-label="Toggle sidebar"
        onClick={toggleSidebar}
      />
      <Button
        className="mobile ghost"
        icon={Menu}
        aria-label="Open menu"
        onClick={openMenu}
      />
      <span className="divider desktop" />
      <ProjectSwitcher
        p={p}
        expanded={popup === "projects"}
        toggle={() => togglePopup("projects")}
        close={closePopup}
        switchProject={switchProject}
      />
      <span className="crumb">/</span>
      <span className="crumbTitle">{title}</span>
      <div className="grow" />
      <button
        className="globalSearch"
        onClick={command}
        aria-label="Quick search"
      >
        <Search size={16} />
        <span>Search...</span>
        <kbd>⌘ K</kbd>
      </button>
      {demoMode && (
        <Notifications
          expanded={popup === "bell"}
          toggle={() => togglePopup("bell")}
          close={closePopup}
        />
      )}
      <span className="divider" />
      <AccountMenu
        expanded={popup === "account"}
        toggle={() => togglePopup("account")}
        openSettings={() => navigate("settings")}
      />
    </header>
  );
}
