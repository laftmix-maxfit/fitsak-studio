// Usage: node scripts/preview.mjs [port] — local preview that answers like GitHub Pages (/play → play.html, /sites → /sites/).
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname, sep } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".xml": "application/xml", ".txt": "text/plain" };
const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
const isDir = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };

export function start(port) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, "http://localhost");
      let path;
      try { path = decodeURIComponent(url.pathname); } catch { path = "/404"; }
      const base = normalize(join(root, path));
      let file = "";
      if (base === root || base.startsWith(root + sep)) {
        if (path.endsWith("/")) file = join(base, "index.html");
        else if (isFile(base)) file = base;
        else if (isFile(base + ".html")) file = base + ".html";
        else if (isDir(base)) { res.writeHead(301, { location: path + "/" + url.search }); res.end(); return; }
      }
      if (!file || !isFile(file)) { res.writeHead(404, { "content-type": "text/plain" }); res.end("404"); return; }
      res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(readFileSync(file));
    });
    server.listen(port, () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 4173;
  await start(port);
  console.log(`http://localhost:${port}/play`);
}
