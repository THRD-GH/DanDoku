// Produces the static GitHub Pages snapshot in static-site/.
//
// vinext renders the page from a running server, so this script starts the
// production server itself, snapshots the rendered HTML, and shuts it down.
// It used to fetch http://localhost:3001/ and assume you had already started
// that server by hand in another terminal: undocumented, and silently capable
// of snapshotting a stale server.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeServiceWorker } from "../tools/kit/service-worker.ts";

const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "static-site");
// Take an OS-assigned free port by default. A fixed port meant that any other
// server already listening there would be snapshotted instead of ours, which
// is exactly how a stale process can end up published as the live site.
async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
const PORT = process.env.PAGES_PORT ? Number(process.env.PAGES_PORT) : await freePort();

// Single source of truth: app/layout.tsx owns the public origin. The asset
// paths no longer depend on it, since they are relative, but the metadata, the
// CNAME, robots.txt and the sitemap all do.
const layout = await readFile(path.join(root, "app", "layout.tsx"), "utf8");
const match = layout.match(/export const SITE_URL\s*=\s*["']([^"']+)["']/);
if (!match) throw new Error("Could not read SITE_URL from app/layout.tsx");
const SITE_URL = match[1];
const games = JSON.parse(await readFile(path.join(root, "games.json"), "utf8"));
console.log(`site: ${SITE_URL}  port: ${PORT}`);

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`);
}

// Resolve vinext's real CLI entry from its own package manifest rather than
// hardcoding a path that can move between releases.
// vinext does not expose ./package.json through its exports map, so read it
// off disk rather than via require.resolve.
const vinextManifestPath = path.join(root, "node_modules", "vinext", "package.json");
const vinextManifest = JSON.parse(await readFile(vinextManifestPath, "utf8"));
const vinextBin = path.join(path.dirname(vinextManifestPath), vinextManifest.bin.vinext);

const server = spawn(
  process.execPath,
  [vinextBin, "start", "--port", String(PORT)],
  { cwd: root, stdio: ["ignore", "inherit", "inherit"] },
);
server.on("error", (error) => {
  console.error("Failed to start the production server:", error);
  process.exitCode = 1;
});

let html;
try {
  const response = await waitForServer(`http://localhost:${PORT}/`);
  html = await response.text();
} finally {
  server.kill();
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(path.join(root, "dist", "client"), output, { recursive: true });

// vinext builds for the server root and emits root-absolute asset paths. Make
// them relative instead, so the snapshot runs wherever it is served: the root
// of dandoku.com, thrd-gh.github.io/DanDoku/, or a local folder. Every game
// already builds this way (Vite `base: './'`), and the one time this page did
// not, a base path that did not exist on the live domain 404'd every
// stylesheet and script on the site.
//
// Relative URLs in the page resolve against the document, which is the page
// itself, so this holds at any depth. Metadata URLs stay absolute: og:image and
// canonical have to be, and 404.html is served for arbitrary paths, so its
// links must keep pointing at the domain root.
//
// The deploymentId in next.config.ts puts "?dpl=" on the two fonts the page asks for
// first, but not on the same fonts in its styles, so they would be fetched twice.
html = html
  .replaceAll("?dpl=dandoku", "")
  .replaceAll('href="/_next/', 'href="./_next/')
  .replaceAll('src="/_next/', 'src="./_next/')
  .replaceAll('url(/_next/', "url(./_next/")
  .replaceAll('href="/favicon.', 'href="./favicon.')
  .replaceAll('href="/icons/', 'href="./icons/')
  .replaceAll('href="/manifest.webmanifest"', 'href="./manifest.webmanifest"');

// vinext emits a few Cloudflare-Workers build artifacts into dist/client that
// GitHub Pages has no use for. _headers in particular is a Cloudflare Pages and
// Netlify convention: Pages ignores it entirely, so the immutable cache policy
// it declares never applied: assets are served with max-age=600 regardless.
// They were all being published as public files, so drop them.
for (const junk of ["_headers", ".assetsignore", "vinext-client-entry-manifest.json", ".vite"]) {
  await rm(path.join(output, junk), { recursive: true, force: true });
}

await writeFile(path.join(output, "index.html"), html);
await writeFile(path.join(output, ".nojekyll"), "");

// A Pages deployment made from an uploaded artifact carries its custom domain
// in a CNAME file. Emitting it from SITE_URL keeps the deployed domain and the
// metadata origin from drifting apart.
const { hostname } = new URL(SITE_URL);
if (!hostname.endsWith("github.io")) {
  await writeFile(path.join(output, "CNAME"), hostname + "\n");
  console.log(`wrote CNAME -> ${hostname}`);
}

// GitHub Pages serves 404.html for any unmatched path. Without one, a visitor
// who mistypes a URL gets GitHub's own error page, which says nothing about
// this site and offers no way back into it.
//
// GitHub Pages tells capital letters apart, so /Kakuro/ is not /kakuro/. The
// page sends anyone who typed a game's name that way on to the game, with the
// rest of the address left as it is.
const notFound = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Page not found · DanDoku</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.svg">
<script>
(() => {
  const [, name, ...rest] = location.pathname.split("/");
  const game = ${JSON.stringify(games.map((game) => game.slug))}.find((slug) => slug === name.toLowerCase());
  if (game && game !== name) location.replace("/" + [game, ...(rest.length ? rest : [""])].join("/") + location.search + location.hash);
})();
</script>
<style>
:root{--ink:#17273d;--coral:#f06951;--night:#111c2b}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:40px 24px;
background:var(--night);color:#fff;font:16px/1.6 ui-sans-serif,system-ui,Arial,sans-serif}
main{max-width:560px;text-align:center}
.mark{display:inline-flex;font-size:25px;font-weight:820;letter-spacing:-.055em;margin-bottom:36px}
.mark i{font-style:normal;color:var(--coral)}
h1{margin:0 0 14px;font-size:clamp(38px,7vw,60px);line-height:1;letter-spacing:-.05em}
p{margin:0 0 30px;color:#b8c2cf}
.links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
a{padding:13px 18px;border:1px solid rgba(255,255,255,.35);border-radius:4px;
color:#fff;text-decoration:none;font-size:13px;font-weight:700}
a.primary{background:var(--coral);border-color:var(--coral);color:var(--night)}
a:hover{background:rgba(255,255,255,.12)}
a.primary:hover{background:#f5816c}
</style>
</head>
<body>
<main>
<span class="mark"><i>Dan</i>Doku</span>
<h1>Page not found</h1>
<p>That page does not exist. The games are all still here.</p>
<div class="links">
<a class="primary" href="/">Home</a>
${games.map((game) => `<a href="/${game.slug}/">/${game.slug}/</a>`).join("\n")}
</div>
</main>
</body>
</html>
`;
await writeFile(path.join(output, "404.html"), notFound);

// robots.txt and sitemap.xml both come from SITE_URL and games.json, so they
// cannot advertise a path this deploy does not actually produce.
await writeFile(
  path.join(output, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
);
const urls = ["/", ...games.map((game) => `/${game.slug}/`)];
await writeFile(
  path.join(output, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join("\n") +
    `\n</urlset>\n`,
);
console.log(`wrote 404.html, robots.txt and sitemap.xml (${urls.length} urls)`);

// The chunks carry root-absolute asset references too, for the assets they
// pull in at runtime. Make those relative on the same reasoning.
const chunkDir = path.join(output, "_next", "static", "chunks");
for (const name of await readdir(chunkDir)) {
  if (!name.endsWith(".js")) continue;
  const file = path.join(chunkDir, name);
  const source = await readFile(file, "utf8");
  await writeFile(file, source.replaceAll('"/_next/', '"./_next/').replaceAll("'/_next/", "'./_next/"));
}

// The page opens without a connection, like the games, and with the worker they have
// from dandoku-kit. The worker keeps every file of the folder it is written for, so
// that folder is a copy without what only other programs read. The games come into
// static-site/ later and look after themselves: a browser gives /killer/ to Killer's
// worker, and this one answers for the home page alone.
const FOR_OTHERS = /^(404\.html|CNAME|robots\.txt|sitemap\.xml|og\.jpg|link-cards)$/;
const kept = await mkdtemp(path.join(tmpdir(), "dandoku-home-"));
try {
  await cp(output, kept, { recursive: true, filter: (file) => !FOR_OTHERS.test(path.relative(output, file)) });
  writeServiceWorker({ prefix: "dd", dist: kept });
  await cp(path.join(kept, "sw.js"), path.join(output, "sw.js"));
} finally {
  await rm(kept, { recursive: true, force: true });
}

// Fail loudly rather than shipping a snapshot that points at the wrong origin.
const problems = [];
// Every game's page names a picture for when a link to it is shared.
for (const { slug } of games) {
  if (!existsSync(path.join(output, "link-cards", `${slug}.jpg`))) problems.push(`link-cards/${slug}.jpg is missing: draw it with scripts/link-cards.mjs`);
}
if (html.includes("dpl=")) problems.push("the page still asks for files with ?dpl=, and would fetch them twice");
for (const junk of ["_headers", ".assetsignore", "vinext-client-entry-manifest.json", ".vite"]) {
  if (existsSync(path.join(output, junk))) problems.push(`build artifact ${junk} leaked into the published site`);
}
if (!html.includes(`${SITE_URL}/og.jpg`)) problems.push(`og:image does not point at ${SITE_URL}/og.jpg`);
for (const file of ["favicon.svg", "favicon.ico", "manifest.webmanifest", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"]) {
  if (!existsSync(path.join(output, file))) problems.push(`${file} is missing from the published site`);
}
if (!html.includes('href="./icons/apple-touch-icon.png"')) problems.push("the page does not name its icon for a phone's home screen");
if (html.includes("localhost")) problems.push("snapshot still contains a localhost URL");
// Assets must be relative, so the page runs wherever it is served. Either
// mistake, a root-absolute path or a base-path prefix that does not exist on
// the domain, makes every stylesheet and script 404, which is what took the
// live site down once already.
if (/(?:src|href)="\/_next\//.test(html)) problems.push("snapshot has root-absolute _next asset paths; they must be relative");
if (/(?:src|href)="\/[^"/][^"]*\/_next\//.test(html)) problems.push("snapshot has a base-path prefix on its asset paths; they must be relative");
if (!html.includes('"./_next/')) problems.push("snapshot has no relative _next asset paths at all");
if (problems.length) {
  console.error("Snapshot verification failed:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

console.log(`Snapshot written to static-site/ (${html.length} bytes of HTML), verified against ${SITE_URL}`);
