const REFRESH_MS = 30_000;
const STALE_MS = 90_000;
const CONCURRENT_LOOKUPS = 3;

// The Nerd Font glyphs and light colors from the old Herdr sidebar.
const markers = {
  draft: ["\uf4dd", "Draft", "#656d76", "#9198a1"],
  open: ["\uf407", "Open", "#1a7f37", "#3fb950"],
  approved: ["\ueab2", "Approved", "#1a7f37", "#3fb950"],
  changes: ["\ueb43", "Changes requested", "#cf222e", "#ff7b72"],
  commented: ["\uea6b", "Review comment", "#656d76", "#9198a1"],
  rereview: ["\uea70", "Needs another look", "#9a6700", "#e3b341"],
  merged: ["\uf419", "Merged", "#8250df", "#ab7df8"],
  closed: ["\uf4dc", "Closed", "#cf222e", "#ff7b72"],
};

export function marker(status, dark) {
  const [glyph, label, lightColor, darkColor] = markers[status.kind];
  return { glyph, color: dark ? darkColor : lightColor, label: `PR #${status.number} · ${label}` };
}

function reviewKind(reviews, head) {
  const byReviewer = new Map();
  const submitted = reviews.filter(review => review.submitted_at && review.state !== "PENDING" && review.user?.type === "User");
  submitted.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.id - b.id);
  for (const review of submitted) {
    const reviewer = review.user.id ?? review.user.login.toLowerCase();
    const previous = byReviewer.get(reviewer);
    // A comment replaces a change request. An approval survives comments until a later
    // change request or dismissal. A dismissed review never revives an earlier verdict.
    if (previous?.state === "APPROVED" && review.state === "COMMENTED") continue;
    byReviewer.set(reviewer, review);
  }
  const current = [...byReviewer.values()];
  if (current.some(r => r.state === "CHANGES_REQUESTED" && r.commit_id === head)) return "changes";
  if (current.some(r => r.state === "CHANGES_REQUESTED" && r.commit_id !== head)) return "rereview";
  if (current.some(r => r.state === "APPROVED")) return "approved";
  if (current.some(r => r.state === "COMMENTED" && r.commit_id === head)) return "commented";
  if (current.some(r => r.commit_id !== head)) return "rereview";
  return "open";
}

export async function readPrStatus(exec, key, branch) {
  const [on, cwd] = JSON.parse(key);
  const options = { on, cwd, timeout: 10_000 };
  const remote = await exec("git", ["remote", "get-url", "origin"], options);
  if (remote.code !== 0) return null;
  const repo = /^(?:git@github\.com:|(?:https?|ssh):\/\/(?:git@)?github\.com\/)([\w-]+\/[\w.-]+)\/?$/i.exec(remote.stdout.trim())?.[1]?.replace(/\.git$/i, "");
  if (!repo) return null;
  const gh = async args => {
    const result = await exec("gh", args, options);
    if (result.code !== 0) throw new Error(result.stderr || "GitHub lookup failed");
    return JSON.parse(result.stdout);
  };
  const prs = await gh(["pr", "list", "--repo", `github.com/${repo}`, "--head", branch, "--state", "all", "--limit", "100",
    "--json", "number,state,isDraft,headRefName,headRepositoryOwner,updatedAt,headRefOid"]);
  const owner = repo.split("/")[0].toLowerCase();
  const candidates = prs.filter(pr => pr.headRefName === branch && pr.headRepositoryOwner?.login?.toLowerCase() === owner);
  candidates.sort((a, b) => Number(b.state === "OPEN") - Number(a.state === "OPEN")
    || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || b.number - a.number);
  const pr = candidates[0];
  if (!pr) return null;
  if (pr.state === "MERGED") return { number: pr.number, kind: "merged" };
  if (pr.state === "CLOSED") return { number: pr.number, kind: "closed" };
  if (pr.isDraft) return { number: pr.number, kind: "draft" };
  const pages = await gh(["api", "--hostname", "github.com", "--paginate", "--slurp", `repos/${repo}/pulls/${pr.number}/reviews?per_page=100`]);
  return { number: pr.number, kind: reviewKind(pages.flat(), pr.headRefOid) };
}

export class PrStatuses {
  constructor(exec) {
    this.exec = exec;
    this.entries = new Map();
  }

  get(key, branch) {
    const entry = this.entries.get(key);
    if (entry?.branch === branch && Date.now() - entry.updatedAt < STALE_MS) return entry.status;
    return null;
  }

  refresh(git, cx) {
    const now = Date.now();
    const due = [];
    for (const [key, entry] of this.entries) if (git[key]?.branch !== entry.branch) this.entries.delete(key);
    for (const [key, info] of Object.entries(git)) {
      if (!info?.branch || info.branch === "(detached)") continue;
      const entry = this.entries.get(key);
      if (!entry || now - entry.checkedAt >= REFRESH_MS) due.push([key, info.branch]);
    }
    if (this.refreshing || !due.length) return;
    this.refreshing = true;
    cx.spawn(async cx => {
      let next = 0;
      try {
        await Promise.all(Array.from({ length: Math.min(CONCURRENT_LOOKUPS, due.length) }, async () => {
          while (next < due.length) {
            const [key, branch] = due[next++];
            if (git[key]?.branch !== branch) continue;
            const entry = this.entries.get(key) ?? { branch };
            this.entries.set(key, entry);
            try {
              entry.status = await readPrStatus(this.exec, key, branch);
              entry.updatedAt = Date.now();
            } catch {
              // A temporary GitHub failure keeps the last good result until it expires.
            } finally {
              entry.checkedAt = Date.now();
            }
            cx.notify();
          }
        }));
      } finally {
        this.refreshing = false;
      }
    });
  }
}
