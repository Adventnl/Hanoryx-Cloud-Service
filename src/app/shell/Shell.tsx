import { Suspense } from "react";
import { ProjectGlobe } from "../../animations/globe/ProjectGlobe";
import { useShellControls } from "../../hooks/useShellControls";
import { route } from "../../state/navigation";
import { pages } from "../navigation";
import { Page, hostingRoute } from "../PageRouter";
import { Header } from "./Header";
import { ProviderNotice } from "./ProviderNotice";
import { command } from "./QuickSearch";
import { Sidebar } from "./Sidebar";

export function Shell() {
  const controls = useShellControls(command);
  const { collapsed, mobile, closeMenu } = controls;
  const { p, page, pid, detail } = route();
  const shared =
    hostingRoute() &&
    !(
      page === "applications" &&
      ["new", "edit", "github", "site"].includes(detail)
    );
  const title = pages.find((x) => x[0] === page)?.[1] || "Overview";
  document.title = title + " · " + (p ? p.name + " · " : "") + "Hanoryx Cloud";
  return (
    <div
      className={
        "shell " + (collapsed ? "collapsed " : "") + (mobile ? "open" : "")
      }
    >
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      {mobile && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={closeMenu}
        />
      )}
      <Sidebar
        p={p}
        page={page}
        navigate={controls.navigate}
        closeMenu={closeMenu}
      />
      <section className="body" inert={mobile}>
        <Header p={p} page={page} title={title} {...controls} />
        <main data-route={page} id="main" tabIndex={-1}>
          <ProjectGlobe page={page} pid={pid} title={title} />
          <ProviderNotice />
          <div className="scene" data-workload={shared || undefined}>
            <Suspense
              key={shared ? "hosting/" + pid : location.hash}
              fallback={<div className="skeleton" />}
            >
              <Page />
            </Suspense>
          </div>
        </main>
      </section>
    </div>
  );
}
