import type { Project } from "../domain/types";
import { db } from "./workspace";

export function route() {
  const [pid = "all", page = "overview", detail = "", tab = "", section = ""] =
    location.hash
      .slice(2)
      .split("/")
      .map((x) => {
        try {
          return decodeURIComponent(x);
        } catch {
          return "";
        }
      });
  const p = db.projects.find((x) => x.id === pid);
  return {
    pid: pid || "all",
    page,
    detail,
    tab,
    section,
    p,
    projects: p ? [p] : db.projects.filter((x) => !x.archived),
  };
}

export function go(
  page = "overview",
  p?: Project,
  detail = "",
  tab = "",
  section = "",
) {
  location.hash =
    "/" +
    [
      p?.id || "all",
      page,
      encodeURIComponent(detail),
      encodeURIComponent(tab),
      encodeURIComponent(section),
    ]
      .join("/")
      .replace(/\/+$/, "");
}
