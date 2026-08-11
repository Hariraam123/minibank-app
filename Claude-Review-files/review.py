#!/usr/bin/env python3
"""
Automated PR code review using the Claude Code CLI (subscription OAuth,
no Anthropic API key), posted back to an Azure DevOps pull request as a
comment thread.

No third-party marketplace extension, no api.anthropic.com calls — the
locally installed `claude` CLI does the review, authenticated via
CLAUDE_CODE_OAUTH_TOKEN (generated once with `claude setup-token`).

Runs inside an Azure DevOps pipeline, on a self-hosted agent, triggered
on PR creation/update. Requires env vars (all provided automatically
except CLAUDE_CODE_OAUTH_TOKEN):
    CLAUDE_CODE_OAUTH_TOKEN
    SYSTEM_ACCESSTOKEN
    SYSTEM_PULLREQUEST_PULLREQUESTID
    SYSTEM_PULLREQUEST_TARGETBRANCH
    BUILD_REPOSITORY_ID
    SYSTEM_TEAMPROJECT
    SYSTEM_COLLECTIONURI
"""

import json
import os
import subprocess
import sys
import urllib.parse

import requests

CLAUDE_CODE_OAUTH_TOKEN = os.environ["CLAUDE_CODE_OAUTH_TOKEN"]
ADO_TOKEN = os.environ["SYSTEM_ACCESSTOKEN"]

PR_ID = os.environ["SYSTEM_PULLREQUEST_PULLREQUESTID"]
TARGET_BRANCH = os.environ["SYSTEM_PULLREQUEST_TARGETBRANCH"].replace("refs/heads/", "")
REPO_ID = os.environ["BUILD_REPOSITORY_ID"]
PROJECT = os.environ["SYSTEM_TEAMPROJECT"]
COLLECTION_URI = os.environ["SYSTEM_COLLECTIONURI"].rstrip("/")

# Cap diff size sent to the model — large diffs get truncated to keep
# latency sane. Adjust as needed.
MAX_DIFF_CHARS = 60_000

# Claude Code CLI settings. CLAUDE_CLI_PATH lets you override if `claude`
# isn't on PATH for the agent's service account. CLAUDE_MODEL accepts an
# alias (sonnet/opus/haiku) or a full model name.
CLAUDE_CLI_PATH = os.environ.get("CLAUDE_CLI_PATH", "claude")
CLAUDE_MODEL = os.environ.get("CLAUDE_MODEL", "sonnet")
CLAUDE_MAX_TURNS = os.environ.get("CLAUDE_MAX_TURNS", "4")
CLAUDE_TIMEOUT_SECONDS = int(os.environ.get("CLAUDE_TIMEOUT_SECONDS", "600"))


def get_diff() -> str:
    subprocess.run(["git", "fetch", "origin", TARGET_BRANCH], check=True)
    result = subprocess.run(
        ["git", "diff", f"origin/{TARGET_BRANCH}...HEAD"],
        check=True,
        capture_output=True,
        text=True,
    )
    diff = result.stdout
    if len(diff) > MAX_DIFF_CHARS:
        diff = diff[:MAX_DIFF_CHARS] + "\n\n...[diff truncated for length]..."
    return diff


def review_with_claude(diff: str) -> str:
    system_prompt = """
        "Project context for this repository (MiniBank):

         Languages and tools in this repo:
         - Go 1.25 (Backend API using net/http)
         - Angular 19 (TypeScript)
         - Azure SQL (T-SQL)
         - JavaScript 
         - Node.js
         - Azure Pipelines YAML
         - Docker
         - Helm
         - Kubernetes (AKS)
         - Azure API Management
         - Azure App Service
         - Azure Container Registry

         The Drizzle ORM under database/schema/ is legacy reference material and should not be treated as the active data-access layer. Use database/azure-sql/schema.sql as the source of truth.

         The backend authenticates to Azure SQL using Azure AD Workload Identity. Do not recommend password-based database authentication unless a PR explicitly introduces it.

         The Helm chart under deploy/helm/minibank-api already follows good practices such as:
         - Resource Requests/Limits
         - Liveness & Readiness Probes
         - Required Values validation
         - No plaintext secrets

         Treat these as the repository standard and report any regressions.

         Known accepted limitation:
         Do not repeatedly report the lack of server-side authorization unless the PR introduces a new sensitive endpoint (financial transactions or PII exposure).

         Do not report SQL Injection when SQL is built using values already validated against a hardcoded allowlist.

         Find the exact file and line number where the changes were made that are not upto coding standards and bestpractices.

         --------------------------------------------------------

         Review ONLY the files changed in this Pull Request.

         Review for:

         - Security
         - Performance
         - Reliability
         - Architecture
         - Code Quality
         - Best Practices
         - Go
         - Angular
         - Azure SQL
         - Docker
         - Helm
         - Kubernetes
         - Azure Infrastructure
         - Azure Pipelines

         Severity Levels:
         Critical
         High
         Medium
         Low
         None
         N/A

         Output Requirements (MANDATORY)

         Return ONLY a Markdown table.

         Do NOT use headings.
         Do NOT use numbered lists.
         Do NOT use bullet points.
         Do NOT include explanations outside the table.
         Do NOT include code blocks.

         The table MUST contain these columns exactly:

         | Category | Findings | Severity |

         The table MUST contain these rows exactly in this order:

         | Overview |
         | Security |
         | Performance |
         | Reliability |
         | Architecture |
         | Code Quality |
         | Best Practices |
         | Go |
         | Angular |
         | Azure SQL |
         | Docker |
         | Helm |
         | Kubernetes |
         | Azure Infrastructure |
         | Azure Pipelines |
         | Overall Risk |

         Rules:

         - Always include every row.
         - If a category has no findings, write "No issues found."
         - Findings must be concise (maximum 2 sentences).
         - Severity must be one of:
           Critical, High, Medium, Low, None, or N/A.
         - Overall Risk must summarize whether the PR is safe to merge.

          Base your review ONLY on the supplied Git diff.."""
     

    cmd = [
        CLAUDE_CLI_PATH,
        "-p",  # headless / print mode, no interactive REPL
        "--output-format", "json",
        "--append-system-prompt", system_prompt,
        "--allowedTools", "",           # no tool use — pure text-in, text-out
        "--permission-mode", "dontAsk",  # never block waiting on a prompt
        "--max-turns", CLAUDE_MAX_TURNS,
    ]
    if CLAUDE_MODEL:
        cmd += ["--model", CLAUDE_MODEL]

    env = dict(os.environ)
    env["CLAUDE_CODE_OAUTH_TOKEN"] = CLAUDE_CODE_OAUTH_TOKEN
    # Presence of an API key would take precedence over the subscription
    # token, so make sure the subprocess never sees one.
    env.pop("ANTHROPIC_API_KEY", None)
    env.pop("ANTHROPIC_AUTH_TOKEN", None)

    prompt = f"Review this diff:\n\n```diff\n{diff}\n```"

    try:
        result = subprocess.run(
            cmd,
            input=prompt,
            text=True,
            capture_output=True,
            env=env,
            timeout=CLAUDE_TIMEOUT_SECONDS,
        )
    except FileNotFoundError:
        print(
            f"Claude Code CLI not found at '{CLAUDE_CLI_PATH}'. Install it on this "
            f"self-hosted agent with: npm install -g @anthropic-ai/claude-code",
            file=sys.stderr,
        )
        raise
    except subprocess.TimeoutExpired:
        print(f"Claude Code CLI timed out after {CLAUDE_TIMEOUT_SECONDS}s.", file=sys.stderr)
        raise

    if result.returncode != 0:
        print(
            f"Claude Code CLI exited with code {result.returncode}\n"
            f"stderr:\n{result.stderr}\nstdout:\n{result.stdout}",
            file=sys.stderr,
        )
        result.check_returncode()

    stdout = result.stdout.strip()
    if not stdout:
        raise RuntimeError("Claude Code CLI produced no output.")

    # `claude -p --output-format json` wraps the answer in an envelope:
    # {"result": "<markdown review text>", "cost_usd": ..., ...}
    try:
        envelope = json.loads(stdout)
    except json.JSONDecodeError:
        # Fallback: treat raw stdout as the review text if it wasn't
        # wrapped in the expected envelope for some reason.
        return stdout

    return str(envelope.get("result", "")).strip()


def post_pr_comment(markdown: str) -> None:
    encoded_repo = urllib.parse.quote(REPO_ID, safe="")
    url = (
        f"{COLLECTION_URI}/{urllib.parse.quote(PROJECT)}/_apis/git/"
        f"repositories/{encoded_repo}/pullRequests/{PR_ID}/threads"
        f"?api-version=7.1"
    )
    body = {
        "comments": [
            {
                "parentCommentId": 0,
                "content": f"### Claude PR Review\n\n{markdown}",
                "commentType": 1,
            }
        ],
        "status": 1,  # active
    }
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {ADO_TOKEN}",
            "Content-Type": "application/json",
        },
        data=json.dumps(body),
        timeout=60,
    )
    if not resp.ok:
        print(f"Failed to post PR comment: {resp.status_code} {resp.text}", file=sys.stderr)
        resp.raise_for_status()


def main():
    diff = get_diff()
    if not diff.strip():
        print("No diff detected — skipping review.")
        return

    review = review_with_claude(diff)
    print(review)  # also visible in pipeline logs
    post_pr_comment(review)


if __name__ == "__main__":
    main()