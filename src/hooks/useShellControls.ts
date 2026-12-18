import { useEffect, useState } from "react";
import type { Project } from "../domain/types";
import { go } from "../state/navigation";

export type ShellPopup = "projects" | "bell" | "account";

export function useShellControls(openSearch: () => void) {
  const [popup, pop] = useState<ShellPopup | "">("");
  const [collapsed, collapse] = useState(false);
  const [mobile, open] = useState(false);

  const closePopup = () => pop("");
  const closeMenu = () => open(false);
  const openMenu = () => open(true);
  const toggleSidebar = () => collapse((previous) => !previous);
  const togglePopup = (name: ShellPopup) =>
    pop((previous) => (previous === name ? "" : name));

  useEffect(() => {
    const hide = () => {
      pop("");
      open(false);
    };
    const click = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".anchor")) pop("");
    };
    const resize = () => {
      if (innerWidth > 1000) open(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pop("");
        open(false);
      }
      if (
        !document.querySelector("dialog[open]") &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        pop("");
        openSearch();
      }
    };
    window.addEventListener("resize", resize);
    window.addEventListener("hashchange", hide);
    window.addEventListener("pointerdown", click);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("hashchange", hide);
      window.removeEventListener("pointerdown", click);
      window.removeEventListener("keydown", key);
    };
  }, [openSearch]);

  function navigate(key: string, target?: Project) {
    closePopup();
    closeMenu();
    go(key, target);
  }

  return {
    popup,
    collapsed,
    mobile,
    closePopup,
    closeMenu,
    openMenu,
    toggleSidebar,
    togglePopup,
    navigate,
  };
}
