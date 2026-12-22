import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const entries = [join(root, "main.tsx")];
const extensions = [".ts", ".tsx", ".css", ".json"];

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const path = join(directory, item.name);
    if (item.isDirectory()) return sourceFiles(path);
    return !item.name.endsWith(".d.ts") &&
      extensions.some((ext) => item.name.endsWith(ext))
      ? [path]
      : [];
  });
}

function dependencies(path) {
  const code = readFileSync(path, "utf8");
  if (path.endsWith(".json")) return [];
  if (path.endsWith(".css")) {
    return [...code.matchAll(/@import\s+["']([^"']+)["']/g)].map(
      ([, specifier]) => specifier,
    );
  }

  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const imports = [];
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier && ts.isStringLiteral(specifier))
        imports.push(specifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [specifier] = node.arguments;
      if (specifier && ts.isStringLiteral(specifier))
        imports.push(specifier.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return imports;
}

function resolveImport(path, specifier) {
  const stem = resolve(dirname(path), specifier);
  return [stem, ...extensions.map((ext) => stem + ext)].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
}

const allowedLayers = {
  domain: ["domain"],
  simulation: ["domain", "simulation"],
  api: ["api"],
  state: ["api", "domain", "simulation", "state"],
  hooks: ["domain", "state", "hooks"],
  animations: ["domain", "state", "animations"],
  components: ["domain", "state", "hooks", "animations", "components"],
  features: [
    "api",
    "domain",
    "state",
    "hooks",
    "animations",
    "components",
    "features",
  ],
  pages: [
    "api",
    "live",
    "domain",
    "state",
    "hooks",
    "animations",
    "components",
    "features",
    "pages",
  ],
  app: [
    "live",
    "domain",
    "simulation",
    "state",
    "hooks",
    "animations",
    "components",
    "features",
    "pages",
    "app",
  ],
  styles: ["styles", "live"],
  live: ["api", "live", "components", "domain", "state", "features"],
  "main.tsx": ["app", "animations", "styles"],
};

const files = sourceFiles(root).sort();
const sources = new Set(files);
const graph = new Map(files.map((file) => [file, []]));
const issues = new Set();
const label = (file) => relative(root, file);
const layer = (file) => label(file).split(sep)[0];

for (const [file, edges] of graph) {
  for (const specifier of dependencies(file)) {
    if (!specifier.startsWith(".")) continue;
    const target = resolveImport(file, specifier);
    if (layer(file) === "live" && target === resolve(root, "../vendor/supabase/studio/packages/pg-meta/src/query/Query.utils.ts")) continue;
    if (!sources.has(target)) {
      issues.add(`${label(file)} imports unresolved source ${specifier}`);
      continue;
    }
    if (!allowedLayers[layer(file)]?.includes(layer(target))) {
      issues.add(`${label(file)} cannot import ${label(target)}`);
    }
    edges.push(target);
  }
}

const reachable = new Set();
const visiting = new Set();
function visit(file) {
  if (visiting.has(file)) {
    issues.add(
      `Circular import: ${[...visiting, file].map(label).join(" → ")}`,
    );
    return;
  }
  if (reachable.has(file)) return;
  visiting.add(file);
  for (const target of graph.get(file) ?? []) visit(target);
  visiting.delete(file);
  reachable.add(file);
}
entries.forEach(visit);
for (const file of files) {
  if (!reachable.has(file)) issues.add(`Unreachable source: ${label(file)}`);
}

if (issues.size) {
  console.error([...issues].join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `Checked boundaries and reachability for ${files.length} source files.`,
  );
}
