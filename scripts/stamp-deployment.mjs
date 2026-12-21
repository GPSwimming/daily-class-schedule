import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const version = process.argv[2] || process.env.GITHUB_SHA;
if (!/^[a-f0-9]{40}$/.test(version || "")) throw new Error("Expected a full Git commit SHA.");
const dist = process.argv[3] || "dist";
for (const file of ["index.html", "month-pass/index.html"]) {
  const path = join(dist, file);
  let html = await readFile(path, "utf8");
  if (file === "index.html") {
    const meta = /<meta name="swim-app-version" content="[^"]+"\s*\/?\s*>/;
    if (!meta.test(html)) throw new Error("Missing app version meta tag");
    html = html.replace(meta, '<meta name="swim-app-version" content="' + version + '">');
  }
  // All local JS/CSS references in the artifact get the same immutable cache key.
  html = html.replace(/((?:src|href)=")(?!https?:|\/\/)([^"?#]+\.(?:js|css))(?:\?[^"#]*)?(")/gi,
    (_match, prefix, relative, quote) => prefix + relative + "?v=" + version + quote);
  await writeFile(path, html);
}
await writeFile(join(dist, "version.json"), JSON.stringify({ version }) + "\n");
