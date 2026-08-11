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
        "Project context for this repo (MiniBank):

     Languages and tools in this repo: Go 1.25 (backend API, standard
     library net/http, no framework), TypeScript with Angular 19 (frontend,
     standalone components), T-SQL / Azure SQL (schema and seed scripts),
     JavaScript/Node.js (one standalone traffic-generation script), YAML
     (Azure Pipelines and Helm chart templates), and Dockerfile (multi-stage
     builds for both backend and frontend). Infra tooling: Docker, Helm,
     Kubernetes (AKS), Nginx, and Azure Pipelines CI/CD. Azure services in
     use: Azure SQL Database, Azure Container Registry, AKS, Azure API
     Management as the API front door, Azure App Service (site-containers)
     for the frontend, and AKS Workload Identity Federation for database
     auth. A Drizzle ORM + Zod schema exists under database/schema/ but is
     explicitly unused legacy reference material for an earlier Postgres
     design — do not review it as if it were the live data-access path;
     database/azure-sql/schema.sql is authoritative instead.

     Backend connects to Azure SQL via AAD workload identity — there is no
     password or connection-string secret anywhere in this codebase. Flag
     any new code that introduces a password-based database connection
     instead of reusing the existing azuread connector pattern.

     The Helm chart at deploy/helm/minibank-api is an existing good-practice
     reference: resource requests/limits, liveness/readiness probes,
     required-value guards on Values, and no plaintext secrets. Hold any new
     infrastructure changes to that same bar, and flag regressions from it
     more strictly than you would on a chart with no existing standard.

     Known accepted limitation: there is currently no server-side
     session/authorization check on any API endpoint after login. Do not
     repeatedly flag this as a new finding on unrelated PRs. Only flag it
     when a PR adds a new sensitive endpoint (financial mutation or PII
     exposure) that still has no server-side authorization check, and in
     that case flag only the new endpoint, not the app's overall design.

     Do not flag string-built SQL as an injection risk if the interpolated
     value is already constrained to a small, hardcoded allowlist validated
     earlier in the same function (for example, a role or status field
     checked against a fixed set of values before use) — that pattern is
     safe as written, not a vulnerability.."""
     
    )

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