import assert from "node:assert/strict";
import test from "node:test";
import { choose } from "../scripts/choose-games.mjs";

const GAME = { slug: "killer", repo: "THRD-GH/KillerSoduku", ref: "main" };
const NEW = "b".repeat(40);
const LIVE = "a".repeat(40);

/** A GitHub that says this about the tests, one answer after the other, and the last one for good. */
function gitHub(...answers) {
  const slept = [];
  return {
    slept,
    sleep: async (ms) => void slept.push(ms),
    ask: async (question) => {
      if (question === "repos/THRD-GH/KillerSoduku/commits/main") return { sha: NEW };
      assert.equal(question, `repos/THRD-GH/KillerSoduku/actions/workflows/test.yml/runs?head_sha=${NEW}&per_page=1`);
      return answers.length > 1 ? answers.shift() : answers[0];
    },
  };
}
const run = (status, conclusion = null) => ({ workflow_runs: [{ status, conclusion }] });
const nothing = { workflow_runs: [] };
const minutes = (slept) => slept.reduce((sum, ms) => sum + ms, 0) / 60_000;

test("a commit whose tests passed goes on the site", async () => {
  const { commit, line } = await choose(GAME, LIVE, gitHub(run("completed", "success")));
  assert.equal(commit, NEW);
  assert.match(line, /tests passed/);
});

test("one whose tests failed does not, and the site keeps what it has", async () => {
  for (const conclusion of ["failure", "cancelled", "timed_out", "startup_failure"]) {
    const { commit, line } = await choose(GAME, LIVE, gitHub(run("completed", conclusion)));
    assert.equal(commit, LIVE, conclusion);
    assert.match(line, /^::warning::.*failed at bbbbbbb.*keeps aaaaaaa/);
  }
});

test("it waits for tests that are still running", async () => {
  const github = gitHub(run("queued"), run("in_progress"), run("in_progress"), run("completed", "success"));
  assert.equal((await choose(GAME, LIVE, github)).commit, NEW);
  assert.equal(github.slept.length, 3);
});

test("but not for ever", async () => {
  const github = gitHub(run("in_progress"));
  assert.equal((await choose(GAME, LIVE, github)).commit, LIVE);
  assert.equal(minutes(github.slept), 20);
});

test("a push of a moment ago is given time to start its tests", async () => {
  assert.equal((await choose(GAME, LIVE, gitHub(nothing, nothing, run("completed", "failure")))).commit, LIVE);
});

test("a game without tests on GitHub goes on the site as before", async () => {
  assert.equal((await choose(GAME, LIVE, gitHub(null))).commit, NEW);
  const github = gitHub(nothing);
  assert.equal((await choose(GAME, LIVE, github)).commit, NEW);
  assert.equal(minutes(github.slept), 1);
});

test("nothing is asked about the commit that is on the site already", async () => {
  const github = gitHub(run("completed", "failure"));
  assert.equal((await choose(GAME, NEW, github)).commit, NEW);
});

test("a new game with failed tests stops the deploy, because there is nothing to fall back on", async () => {
  await assert.rejects(choose(GAME, undefined, gitHub(run("completed", "failure"))), /no earlier version/);
});
