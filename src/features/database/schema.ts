import type { Project } from "../../domain/types";

export const ident = "[a-z_][a-z0-9_]*";

export const types = ["text", "integer", "boolean", "uuid", "timestamp"];

export const database = (p: Project) => "hc_" + p.id;
