#!/usr/bin/env python3
"""
ci/clauedereview.py

Runs inside an Azure DevOps PR-validation pipeline (ci/pr-review.yml). It:
  1. Computes the diff between the PR's target branch and source branch.
  2. Sends that diff to Claude (Anthropic API) with a detailed code-review prompt.
  3. Posts Claude's review as a comment thread on the pull request.
  4. Optionally fails the build if Claude flags blocking issues.

All configuration comes from environment variables set by ci/pr-review.yml.
"""

import json
import os
import re
import subprocess
import sys
import urllib.request
import urllib.error

# ---------------------------------------------------------------------------
# Config from environment
# ---------------------------------------------------------------------------

ANTHROPIC_API_KEY = os.environ["ANTHROPIC_API_KEY"]
ACCESS_TOKEN = os.environ["SYSTEM_ACCESSTOKEN"]
CLAUDE_MODEL = os.environ.get("CLAUDE_MODEL", "claude-sonnet-5")
MAX_DIFF_CHARS = int(os.environ.get("MAX_DIFF_CHARS", "120000"))
FAIL_ON_BLOCKING_ISSUES = os.environ.get("FAIL_ON_BLOCKING_ISSUES", "true").lower() == "true"

ORG_URI = os.environ["ORG_URI"].rstrip("/")            # e.g. https://dev.azure.com/myorg
PROJECT = os.environ["PROJECT"]
REPO_ID = os.environ["REPO_ID"]
PR_ID = os.environ["PR_ID"]
SOURCE_BRANCH = os.environ.get("SOURCE_BRANCH", "")
TARGET_BRANCH = os.environ.get("TARGET_BRANCH", "")

API_VERSION = "7.1"


def log(msg: str) -> None:
    print(f"[claude-pr-review] {msg}", flush=True)


# ---------------------------------------------------------------------------
# Step 1: get the diff
# ---------------------------------------------------------------------------

def strip_ref_prefix(ref: str) -> str:
    return re.sub(r"^refs/heads/", "", ref)


def get_diff() -> str:
    target = strip_ref_prefix(TARGET_BRANCH)
    subprocess.run(["git", "fetch", "origin", target], check=True)
    diff_range = f"origin/{target}...HEAD"
    # Lockfiles / generated artifacts across common stacks — pure noise for a
    # code review and they burn tokens fast. Extend this list for your repo.
    exclude_patterns = [
        # Node / JS / Angular
        "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "*.min.js", "*.min.css",
        # .NET
        "packages.lock.json", "*.designer.cs", "obj/*", "bin/*",
        # Java / Kotlin (Maven & Gradle)
        "*.jar", "*.class", "target/*", "build/*", "gradle.lockfile",
        # Python
        "poetry.lock", "Pipfile.lock", "*.pyc",
        # Ruby / PHP / Rust / Go (common in polyglot/microservice repos)
        "Gemfile.lock", "composer.lock", "Cargo.lock", "go.sum",
        # generic
        "*.lock", "*.svg", "*.map",
    ]
    pathspecs = ["."] + [f":(exclude){p}" for p in exclude_patterns]
    result = subprocess.run(
        ["git", "diff", "--unified=3", diff_range, "--", *pathspecs],
        capture_output=True, text=True, check=True,
    )
    diff = result.stdout
    if len(diff) > MAX_DIFF_CHARS:
        log(f"Diff is {len(diff)} chars, truncating to {MAX_DIFF_CHARS}.")
        diff = diff[:MAX_DIFF_CHARS] + "\n\n... [diff truncated due to size] ..."
    return diff


# ---------------------------------------------------------------------------
# Step 2: call Claude
# ---------------------------------------------------------------------------

REVIEW_SYSTEM_PROMPT = """You are an experienced, meticulous code reviewer performing a pull request review.

Review the provided diff and produce a clear, well-organized review in Markdown with these sections:

## Summary
2-4 sentences on what the PR does and your overall assessment.

## Findings
For each issue found, include: file/line reference, severity (Blocking / Suggestion / Nitpick), a short description, and a concrete fix or recommendation. Group by severity, most severe first. If there are no issues in a category, omit it.

## Positive notes
Brief, genuine callouts of things done well (skip if nothing stands out).

Focus on: correctness/bugs, security vulnerabilities, edge cases, error handling, performance, readability, test coverage, and adherence to common best practices for the language(s) involved. Be specific and cite line numbers or code snippets from the diff. Do not invent issues that aren't supported by the diff. Be concise — prioritize signal over exhaustive commentary.

After the sections above, on its own final line, output exactly one machine-readable tag:
BLOCKING_ISSUES: true
or
BLOCKING_ISSUES: false
depending on whether any Blocking-severity issues were found."""


def call_claude(diff: str) -> str:
    if not diff.strip():
        return ("## Summary\nNo file changes were detected in this diff (after "
                "excluding lockfiles/generated files), so there is nothing to review.\n\n"
                "BLOCKING_ISSUES: false")

    body = {
        "model": CLAUDE_MODEL,
        "max_tokens": 4000,
        "system": REVIEW_SYSTEM_PROMPT,
        "messages": [
            {
                "role": "user",
                "content": (
                    f"Source branch: {SOURCE_BRANCH}\n"
                    f"Target branch: {TARGET_BRANCH}\n\n"
                    f"Here is the diff to review:\n\n```diff\n{diff}\n```"
                ),
            }
        ],
    }

    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-api-key": ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        log(f"Claude API error {e.code}: {err_body}")
        raise

    text_parts = [block["text"] for block in data.get("content", []) if block.get("type") == "text"]
    return "\n".join(text_parts).strip()


# ---------------------------------------------------------------------------
# Step 3: post the review to the PR
# ---------------------------------------------------------------------------

def post_pr_comment(markdown: str) -> None:
    url = (
        f"{ORG_URI}/{PROJECT}/_apis/git/repositories/{REPO_ID}"
        f"/pullRequests/{PR_ID}/threads?api-version={API_VERSION}"
    )
    payload = {
        "comments": [
            {
                "parentCommentId": 0,
                "content": f"### 🤖 Claude code review\n\n{markdown}",
                "commentType": 1,  # text
            }
        ],
        "status": 1,  # active
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {ACCESS_TOKEN}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        log(f"Failed to post PR comment ({e.code}): {err_body}")
        raise


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> int:
    log(f"Reviewing PR {PR_ID}: {SOURCE_BRANCH} -> {TARGET_BRANCH}")

    diff = get_diff()
    log(f"Diff computed ({len(diff)} chars). Calling Claude ({CLAUDE_MODEL})...")

    review = call_claude(diff)
    log("Review received. Posting comment to PR...")

    post_pr_comment(review)
    log("Comment posted.")

    blocking_match = re.search(r"BLOCKING_ISSUES:\s*(true|false)", review, re.IGNORECASE)
    has_blocking = bool(blocking_match and blocking_match.group(1).lower() == "true")

    if has_blocking:
        log("Claude flagged blocking issues.")
        if FAIL_ON_BLOCKING_ISSUES:
            log("FAIL_ON_BLOCKING_ISSUES is true -> failing the build.")
            return 1
    else:
        log("No blocking issues flagged.")

    return 0


if __name__ == "__main__":
    sys.exit(main())