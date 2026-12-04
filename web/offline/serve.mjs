// FleetOps offline: a tiny static server using only Node's built-in modules (no packages, nothing downloaded).
// Serves ./app on http://127.0.0.1:<port>/ for this computer only. Usage: node serve.mjs [port]
import { createServer } from "node:http";
import { createReadStream, realpathSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const appRoot = resolve(fileURLToPath(new URL("./app", import.meta.url)));
const port = Number(process.argv[2] ?? 8765);
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".png": "image/png",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".parquet": "application/octet-stream",
  ".gz": "application/gzip", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

/** The file to serve for a request path, or null. Never anything outside root: each candidate is resolved through
 *  symlinks and checked again, so neither "../" nor a link inside ./app can reach the rest of the disk. */
export function fileFor(urlPath, root = appRoot) {
  let rel;
  try { rel = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  if (rel.includes("\0")) return null;
  let realRoot;
  try { realRoot = realpathSync(root); } catch { return null; }
  const prefix = realRoot + sep;
  const path = resolve(realRoot, "." + sep + rel);
  if (path !== realRoot && !path.startsWith(prefix)) return null;
  for (const candidate of [path, resolve(path, "index.html"), path + ".html"]) {
    let real;
    try { real = realpathSync(candidate); } catch { continue; }
    // A served file is always strictly below the root; the check is written inline so static analysis can follow it.
    if (!real.startsWith(prefix)) continue;
    try { if (statSync(real).isFile()) return real; } catch { /* try the next form */ }
  }
  return null;
}

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (runDirectly) createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  const file = fileFor(req.url ?? "/");
  if (!file) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found"); return; }
  res.writeHead(200, { "Content-Type": types[extname(file).toLowerCase()] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff" });
  if (req.method === "HEAD") { res.end(); return; }
  createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`FleetOps is running at http://127.0.0.1:${port}/`));
