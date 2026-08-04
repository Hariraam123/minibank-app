# Claude PR Review — `ci/` (minibank)

Automatically runs a detailed Claude code review on every pull request and
posts it as a comment on the PR. Can optionally block merges when Claude
flags serious issues.

## Files (this folder)

- `pr-review.yml` — **the registered pipeline** (PR trigger + steps).
  Registered in Azure DevOps as `/ci/pr-review.yml`.
- `clauedereview.py` — diffs the PR, calls Claude, posts the comment.
- `requirements.txt` — Python packages the script depends on.

> Note: there is also a `pr-review.yml` at the repo root. That one is **not**
> the active pipeline — only `ci/pr-review.yml` is registered in Azure
> DevOps. Delete the root copy (or clearly mark it unused) so nobody edits
> the wrong file by mistake.

## How it works

1. A PR is opened/updated against one of the configured target branches.
2. Azure DevOps triggers this pipeline (via the `pr:` trigger in the YAML).
3. The pipeline runs in three explicit, ordered stages:
   - **1. Install Python** (`UsePythonVersion@0`, pinned to 3.11) and verify it.
   - **2. Install required packages** from `ci/requirements.txt`, with pip's
     download cache persisted between runs (`Cache@2`).
   - **3. Run the review** — only after steps 1–2 succeed, via
     `python ci/clauedereview.py`.
4. The review step checks out full history and computes `git diff` between
   the target branch and the PR branch's `HEAD`, across the **whole repo**
   (`api-server`, `frontend`, `database`, `deploy`, `scripts`, etc.) — it
   isn't scoped to a single sub-project, so a PR touching multiple areas
   (e.g. backend + frontend) gets one combined review.
5. The diff is sent to Claude with a structured code-review prompt.
6. Claude's review (Markdown) is posted as a new comment thread on the PR.
7. If Claude's response ends with `BLOCKING_ISSUES: true`, the pipeline step
   exits non-zero, which fails the run — useful if you wire this in as a
   **required** check.

Currently `clauedereview.py` only uses Python's standard library (no
third-party imports), so `requirements.txt` is effectively empty overhead
today — it's there so the pipeline stays correct and self-documenting the
moment you extend the script with a package (e.g. the official `anthropic`
SDK). Just add it to `ci/requirements.txt` and step 2 picks it up
automatically, no pipeline changes needed.

## Setup

### 1. Files are already in place

`ci/pr-review.yml`, `ci/clauedereview.py`, and `ci/requirements.txt` are
already committed at these paths — no path changes needed.

### 2. Create/point the pipeline at `ci/pr-review.yml`

In Azure DevOps: **Pipelines → New pipeline → Azure Repos Git → minibank →
Existing Azure Pipelines YAML file → `/ci/pr-review.yml`**. Save it (don't
run it manually — it's PR-triggered).

If a pipeline already exists pointing at the root `pr-review.yml`, either
repoint it at `/ci/pr-review.yml` or delete it and create a fresh one — don't
run both, or you'll get duplicate review comments on every PR.

### 3. Add your Anthropic API key as a secret

**Pipeline → Edit → Variables → New variable**
- Name: `ANTHROPIC_API_KEY`
- Value: your key from the Anthropic Console
- Check **"Keep this value secret"**

Or use a Library variable group / Azure Key Vault–linked variable group to
share the key with the other minibank pipelines
(`azure-pipelines-backend-build.yml`, etc.) if useful.

### 4. Grant the pipeline permission to comment on PRs

**Project Settings → Repositories → minibank → Security** → find
**"<Project Name> Build Service (<Org Name>)"** → grant:
- **Contribute to pull requests: Allow**

Confirm **"Allow scripts to access the OAuth token"** is enabled for this
pipeline (it's wired via `System.AccessToken` in `pr-review.yml` already).

### 5. (Optional) Make it a required check

**Project Settings → Repos → Branches → (target branch) → Branch policies
→ Build Validation → +** → select the `ci/pr-review.yml` pipeline → set as
required.

## Configuration knobs

All in the `variables:` block of `ci/pr-review.yml`:

| Variable | Default | Purpose |
|---|---|---|
| `CLAUDE_MODEL` | `claude-sonnet-5` | Swap to a larger/smaller model as needed |
| `MAX_DIFF_CHARS` | `120000` | Caps diff size sent to Claude (cost/latency control) |
| `FAIL_ON_BLOCKING_ISSUES` | `true` | Set `false` for advisory-only reviews |

`pr.branches.include` controls which target branches trigger a review.

## Notes & limitations

- Lockfiles and common generated-file patterns (Node, .NET, Java, Python,
  Ruby, PHP, Rust, Go) are excluded from the diff by default — extend the
  list in `clauedereview.py` if minibank has other generated artifacts.
- Very large diffs get truncated at `MAX_DIFF_CHARS`; Claude is told the diff
  was truncated so it doesn't assume full coverage.
- Each new push to the PR re-triggers the pipeline and posts a **new**
  comment thread (Azure DevOps doesn't edit prior threads in place).
- Uses the plain Anthropic Messages API via `urllib` — no third-party HTTP
  library required for the current script.