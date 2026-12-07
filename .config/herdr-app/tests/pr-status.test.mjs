import assert from "node:assert/strict";
import test from "node:test";
import { marker, readPrStatus } from "../mods/spaces-sidebar/pr-status.js";

const key = JSON.stringify([null, "/example/worktree"]);
const branch = "review/feature";
const pr = { number: 12, state: "OPEN", isDraft: false, headRefName: branch,
  headRepositoryOwner: { login: "Example" }, updatedAt: "2026-12-07T10:00:00Z", headRefOid: "head" };

function review(id, state, commit_id = "head", reviewer = 1, type = "User") {
  return { id, state, commit_id, submitted_at: `2026-12-07T10:00:0${id}Z`, user: { id: reviewer, type } };
}

function mockExec(prs, pages) {
  return async (command, args, options) => {
    assert.equal(options.cwd, "/example/worktree");
    if (command === "git") return { code: 0, stdout: "git@github.com:example/repo.git\n" };
    if (args[0] === "pr") {
      assert.equal(args[args.indexOf("--head") + 1], branch);
      return { code: 0, stdout: JSON.stringify(prs) };
    }
    assert.equal(args.at(-1), "repos/example/repo/pulls/12/reviews?per_page=100");
    assert.ok(pages, "only open, non-draft PRs need a review lookup");
    return { code: 0, stdout: JSON.stringify(pages) };
  };
}

test("finds an open PR from the repo owner even when other results are newer", async () => {
  const old = { ...pr, number: 13, state: "MERGED", updatedAt: "2026-12-07T11:00:00Z" };
  const fork = { ...old, number: 14, state: "OPEN", headRepositoryOwner: { login: "another" } };
  assert.deepEqual(await readPrStatus(mockExec([fork, old, pr], [[]]), key, branch), { number: 12, kind: "open" });
});

test("uses the draft, merged, and closed glyphs without reading reviews", async () => {
  for (const [fields, kind] of [[{ isDraft: true }, "draft"], [{ state: "MERGED" }, "merged"], [{ state: "CLOSED" }, "closed"]]) {
    assert.deepEqual(await readPrStatus(mockExec([{ ...pr, ...fields }]), key, branch), { number: 12, kind });
  }
});

test("distinguishes current requests, stale requests, comments, and approvals", async () => {
  const cases = [
    [[[review(1, "CHANGES_REQUESTED")]], "changes"],
    [[[review(1, "CHANGES_REQUESTED", "old")], [review(2, "APPROVED", "head", 2)]], "rereview"],
    [[[review(1, "CHANGES_REQUESTED")], [review(2, "COMMENTED")]], "commented"],
    [[[review(1, "APPROVED", "old"), review(2, "COMMENTED")]], "approved"],
    [[[review(1, "APPROVED"), review(2, "DISMISSED")]], "open"],
    [[[review(1, "CHANGES_REQUESTED", "head", 1, "Bot")]], "open"],
  ];
  for (const [pages, kind] of cases) {
    assert.deepEqual(await readPrStatus(mockExec([pr], pages), key, branch), { number: 12, kind });
  }
});

test("matches the previous sidebar glyphs and light colors", () => {
  assert.deepEqual(marker({ number: 12, kind: "rereview" }, false), {
    glyph: "\uea70", color: "#9a6700", label: "PR #12 · Needs another look",
  });
  assert.equal(marker({ number: 12, kind: "merged" }, true).color, "#ab7df8");
});
