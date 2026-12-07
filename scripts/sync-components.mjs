// Copies components/*.html into every page between its markers, so the pasted copies stay identical.
//   <!-- component:header -->  ...  <!-- /component:header -->
// The component file's leading comment (its pasting instructions) is not copied.
// Usage (from the repo root): node scripts/sync-components.mjs        writes the pages
//                             node scripts/sync-components.mjs --check  exits 1 if any page is stale
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const check = process.argv.includes("--check");

const components = {};
for (const file of readdirSync(join(root, "components"))) {
  if (!file.endsWith(".html")) continue;
  const raw = readFileSync(join(root, "components", file), "utf8").replace(/\r\n/g, "\n");
  components[file.replace(/\.html$/, "")] = raw.replace(/^\s*<!--[\s\S]*?-->\s*\n/, "").trimEnd();
}

let stale = 0;
for (const page of readdirSync(root).filter((f) => f.endsWith(".html"))) {
  const path = join(root, page);
  const before = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const after = before.replace(
    /([ \t]*)<!-- component:([a-z-]+) -->\n[\s\S]*?<!-- \/component:\2 -->/g,
    (match, indent, name) => {
      if (!(name in components)) {
        console.warn(`${page}: no components/${name}.html`);
        return match;
      }
      const body = components[name].split("\n").map((l) => (l ? indent + l : l)).join("\n");
      return `${indent}<!-- component:${name} -->\n${body}\n${indent}<!-- /component:${name} -->`;
    },
  );
  if (after !== before) {
    stale++;
    if (check) console.log(`stale: ${page}`);
    else {
      writeFileSync(path, after);
      console.log(`updated: ${page}`);
    }
  }
}
if (check && stale) process.exit(1);
if (!stale) console.log("all pages up to date");
