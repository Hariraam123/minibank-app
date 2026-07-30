# Claude PR Review — Azure DevOps Pipeline

Automatically runs a detailed Claude code review on every pull request and
posts it as a comment on the PR. Can optionally block merges when Claude
flags serious issues.

## Files

- `azure-pipelines.yml` — the pipeline definition (PR trigger + steps)
- `scripts/claude_pr_review.py` — diffs the PR, calls Claude, posts the comment
- `scripts/requirements.txt` — Python packages the script depends on

## How it works

1. A PR is opened/updated against one of the configured target branches.
2. Azure DevOps triggers the pipeline (via the `pr:` trigger in the YAML).
3. The pipeline runs in three explicit, ordered stages:
   - **1. Install Python** (`UsePythonVersion@0`, pinned to 3.11) and verify it.
   - **2. Install required packages** from `scripts/requirements.txt`, with
     pip's download cache persisted between runs (`Cache@2`) so repeat runs
     install faster.
   - **3. Run the review** — only after steps 1–2 succeed.
4. The review step checks out full history and computes `git diff` between
   the target branch and the PR branch's `HEAD`.
5. The diff is sent to Claude with a structured code-review prompt.
6. Claude's review (Markdown) is posted as a new comment thread on the PR.
7. If Claude's response ends with `BLOCKING_ISSUES: true`, the pipeline step
   exits non-zero, which fails the run — useful if you wire this in as a
   **required** check.

Currently `claude_pr_review.py` only uses Python's standard library (no
third-party imports), so `requirements.txt` is effectively empty overhead
today — it's there so the pipeline stays correct and self-documenting the
moment you extend the script with a package (e.g. the official `anthropic`
SDK). Just add it to `scripts/requirements.txt` and step 2 picks it up
automatically, no pipeline changes needed.

## Setup

### 1. Add the files to your repo

Commit `azure-pipelines.yml` and `scripts/claude_pr_review.py` to the repo you
want reviewed (adjust paths/branches as needed).

### 2. Create the pipeline

In Azure DevOps: **Pipelines → New pipeline → Azure Repos Git → (select repo)
→ Existing Azure Pipelines YAML file → `/azure-pipelines.yml`**. Save it
(don't run it yet — it's PR-triggered, not manually run).

### 3. Add your Anthropic API key as a secret

**Pipelines → Edit → Variables → New variable**
- Name: `ANTHROPIC_API_KEY`
- Value: your key from the Anthropic Console
- Check **"Keep this value secret"**

Or use a Library variable group / Azure Key Vault–linked variable group if
you want to share the key across multiple pipelines.

### 4. Grant the pipeline permission to comment on PRs

The script authenticates with `System.AccessToken` (the pipeline's own
identity) to post comments — no extra secret needed, but it must be granted
rights:

**Project Settings → Repositories → (your repo) → Security** →
find **"<Project Name> Build Service (<Org Name>)"** → grant:
- **Contribute to pull requests: Allow**

Also confirm, in the pipeline's own settings, that
**"Allow scripts to access the OAuth token"** is enabled (Settings tab on the
pipeline, or set at the job level — already wired via `System.AccessToken` in
the YAML above).

### 5. (Optional) Make it a required check

By default, the `pr:` trigger just makes the pipeline run automatically on
PRs and report status — it doesn't block merging by itself. To require it:

**Project Settings → Repos → Branches → (target branch) → Branch policies
→ Build Validation → +** → select this pipeline → set as required.

With `FAIL_ON_BLOCKING_ISSUES: true` (default), a PR with blocking issues
will show a failed required check.

## Configuration knobs

All in the `variables:` block of `azure-pipelines.yml`:

| Variable | Default | Purpose |
|---|---|---|
| `CLAUDE_MODEL` | `claude-sonnet-5` | Swap to a larger/smaller model as needed |
| `MAX_DIFF_CHARS` | `120000` | Caps diff size sent to Claude (cost/latency control) |
| `FAIL_ON_BLOCKING_ISSUES` | `true` | Set `false` for advisory-only reviews |

`pr.branches.include` controls which target branches trigger a review —
edit the list (or use `*`) to match your branching model.

## Notes & limitations

- Lockfiles and a few generated-file patterns are excluded from the diff by
  default (see the `git diff` call in the script) to save tokens — add more
  exclusions there if your repo has other generated artifacts.
- Very large diffs get truncated at `MAX_DIFF_CHARS`; Claude is told the diff
  was truncated so it doesn't assume full coverage.
- Each new push to the PR re-triggers the pipeline and posts a **new**
  comment thread (Azure DevOps doesn't edit prior threads in place). If you'd
  rather update a single thread, the script would need to look up an existing
  thread by a marker string and PATCH it instead of always POSTing — happy to
  add that if you want it.
- This uses the plain Anthropic Messages API via `urllib`, so there are no
  extra Python dependencies beyond `requests` (used only if you extend the
  script) — this keeps the pipeline fast to spin up.
