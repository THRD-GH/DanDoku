// Draws the picture that comes with a shared link to a game: one for each game in
// games.json, in public/link-cards/<slug>.jpg. Names, boards and colours are cut out
// of the built home page, so a game looks the same in both places.
//
//   npm run build && npm run build:pages && node scripts/link-cards.mjs
//
// The pictures are committed. Draw them again when a game joins or its card on the
// home page changes. It needs Edge or Chrome; set BROWSER to use another one.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// What every place that shows such pictures takes: 1200 x 630, and light enough to
// load before anyone scrolls past.
const [WIDTH, HEIGHT] = [1200, 630];
const HEAVIEST = 200_000;

const root = path.resolve(import.meta.dirname, "..");
const site = path.join(root, "static-site");
const output = path.join(root, "public", "link-cards");
const games = JSON.parse(readFileSync(path.join(root, "games.json"), "utf8"));
const home = readFileSync(path.join(site, "index.html"), "utf8");

const browser = [
  process.env.BROWSER ?? "",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].find((file) => file && existsSync(file));
if (!browser) throw new Error("no Edge or Chrome found; set BROWSER");

const cut = (text, pattern, what) => {
  const found = pattern.exec(text);
  if (!found) throw new Error(`the home page has no ${what}`);
  return found[1];
};
const cards = [...home.matchAll(/<article class="(?:game|feature)-card (\w+)"[\s\S]*?<\/article>/g)].map(([card, colour]) => ({
  colour,
  slug: cut(card, /class="play-now" href="\/([^/"]+)\//, `play link on the ${colour} card`),
  board: cut(card, /(<div class="real-preview compact"[\s\S]*?)<div class="card-copy">/, `board on the ${colour} card`),
  line: cut(card, /<p class="eyebrow">([^<]+)</, `line above the name on the ${colour} card`),
  name: cut(card, /<h3>([^<]+)</, `name on the ${colour} card`),
}));

const styles = [...home.matchAll(/<link rel="stylesheet"[^>]*>|<style data-vinext-fonts>[\s\S]*?<\/style>/g)].join("\n");
const fonts = cut(home, /<body class="([^"]+)"/, "fonts on its body");

// A game with two cards on the home page, which is Sudoku, shows both, the last one in
// front and by its name.
const page = (own) => `<!doctype html><html lang="en"><head><meta charset="utf-8">${styles}<style>
body{width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;position:relative;background:var(--night);color:#fff}
.words{position:absolute;left:70px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
.words .wordmark{font-size:50px}
.words:after{content:"";order:1;width:78px;height:5px;margin:30px 0 34px;background:var(--coral)}
.words h1{order:2;margin:0;font-size:92px;font-weight:800;line-height:.98;letter-spacing:-.045em}
.words p{order:3;margin:26px 0 0;font-size:33px;font-weight:500;letter-spacing:-.01em;color:#c3ccd7}
.card.card{position:absolute;top:50%;right:84px;width:450px;height:540px;margin:-270px 0 0;border-radius:18px;border-top-width:11px;display:flex;align-items:center;justify-content:center;box-shadow:0 22px 50px rgba(0,0,0,.42);transform:rotate(3.5deg)}
.card.under{right:196px;transform:rotate(-7deg)}
.card .compact.compact{width:275px;margin:0;zoom:1.4}
</style></head><body class="${fonts}">
<div class="words"><span class="wordmark"><span class="word-dan">Dan</span><span class="word-doku">Doku</span></span><h1>${own.at(-1).name.replace(" ", "<br>")}</h1><p>${own.at(-1).line}</p></div>
${own.map(({ colour, board }, i) => `<div class="card game-card feature-card ${colour}${i < own.length - 1 ? " under" : ""}">${board.replaceAll('src="joker', 'src="./joker')}</div>`).join("\n")}
</body></html>`;

mkdirSync(output, { recursive: true });
const profile = mkdtempSync(path.join(tmpdir(), "link-cards-"));
try {
  for (const { slug } of games) {
    const own = cards.filter((card) => card.slug === slug);
    if (own.length === 0) throw new Error(`the home page has no card for ${slug}`);
    // Beside the home page, for the style sheet, the fonts and the joker.
    const file = path.join(site, `link-card-${slug}.html`);
    const picture = path.join(output, `${slug}.jpg`);
    writeFileSync(file, page(own));
    rmSync(picture, { force: true });
    const { stderr } = spawnSync(browser, [
      "--headless=new", "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1",
      "--allow-file-access-from-files", "--virtual-time-budget=4000",
      `--user-data-dir=${profile}`, `--window-size=${WIDTH},${HEIGHT}`, `--screenshot=${picture}`, pathToFileURL(file).href,
    ], { encoding: "utf8", timeout: 30_000 });
    rmSync(file);
    if (!existsSync(picture)) throw new Error(`no picture for ${slug}: ${stderr}`);
    const { size } = statSync(picture);
    if (size > HEAVIEST) throw new Error(`${slug}.jpg has ${size} bytes`);
    console.log(`${slug}.jpg  ${Math.round(size / 1000)} kB`);
  }
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
