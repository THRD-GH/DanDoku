// Which commit of each game goes on the site: the newest one on its branch, unless its
// tests failed. Then the game stays as it is on the site now, and the others go ahead.
//
//   node scripts/choose-games.mjs chosen.txt      one line for each game: slug repo commit
//
// A game's tests run in its own repository after every push, in the workflow test.yml.
// Their results are public, so there is still no secret anywhere. The workflow's own
// token is only there because GitHub answers few questions an hour without one.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const LIVE = "https://dandoku.com/build-info.json";
/** They take about five minutes. */
const LONGEST = 20 * 60_000;
/** GitHub starts them a few seconds after a push. */
const TO_START = 60_000;
const AGAIN = 15_000;

/** An answer from GitHub, or null if there is no such thing. */
async function askGitHub(question) {
  const token = process.env.GITHUB_TOKEN;
  const get = (headers) => fetch(`https://api.github.com/${question}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "dandoku.com", ...headers },
    signal: AbortSignal.timeout(30_000),
  });
  let response = await get(token ? { authorization: `Bearer ${token}` } : {});
  // The token is this repository's. If it does not do for another one, ask as anybody can.
  if (token && (response.status === 401 || response.status === 403)) response = await get({});
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answers ${response.status} to ${question}`);
  return response.json();
}

/** "passed", "failed", or "none" for a game that has no such tests. Waits while they run. */
async function tests(repo, commit, { ask, sleep }) {
  for (let waited = 0; ; waited += AGAIN) {
    const answer = await ask(`repos/${repo}/actions/workflows/test.yml/runs?head_sha=${commit}&per_page=1`);
    if (answer === null) return "none";
    const run = answer.workflow_runs[0];
    if (run?.status === "completed") return run.conclusion === "success" ? "passed" : "failed";
    if (!run && waited >= TO_START) return "none";
    if (waited >= LONGEST) return "failed";
    await sleep(AGAIN);
  }
}

/** The commit of one game, and a line about it. `live` is the one on the site, if it is there. */
export async function choose({ repo, ref }, live, { ask = askGitHub, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  const newest = (await ask(`repos/${repo}/commits/${ref}`))?.sha;
  if (!newest) throw new Error(`could not find ${repo}@${ref}`);
  const short = newest.slice(0, 7);
  if (newest === live) return { commit: newest, line: `${repo}: ${short}, as on the site now` };
  const result = await tests(repo, newest, { ask, sleep });
  if (result !== "failed") return { commit: newest, line: `${repo}: ${short}, ${result === "passed" ? "tests passed" : "no tests on GitHub"}` };
  if (!live) throw new Error(`the tests of ${repo} failed at ${short}, and the site has no earlier version of it`);
  return { commit: live, line: `::warning::${repo}: the tests failed at ${short}, so the site keeps ${live.slice(0, 7)}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const games = JSON.parse(await readFile(path.join(import.meta.dirname, "..", "games.json"), "utf8"));
  const live = await fetch(LIVE, { cache: "no-store", signal: AbortSignal.timeout(20_000) })
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));
  const chosen = await Promise.all(games.map((game) => choose(game, live.games?.[game.slug])));
  for (const { line } of chosen) console.log(line);
  await writeFile(process.argv[2], games.map(({ slug, repo }, i) => `${slug} ${repo} ${chosen[i].commit}\n`).join(""));
}
