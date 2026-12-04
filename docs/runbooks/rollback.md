# Rollback

## Purpose

Restore the previously approved production content through an URGENT revert PR. GitHub Actions deploys after Mike merges; the Release engineer never merges into `main` or changes production directly.

## When to use

Record the baseline before every production release. Begin rollback immediately, without waiting for new board approval, after a failed production smoke test, an unavailable key page, a clearly higher error rate or a broken core task. Deploying a subsequent fix needs new board approval.

## Before you start

- Have the release issue/PR, full release merge SHA, version, previous production record and your configured GitHub access.
- Before Mike merges, record the previous release tag and its resolved SHA. For the first release there is no earlier production version: record the current `main` SHA instead. Do not guess the previous version from the newest tag.
- Confirm the baseline is the currently deployed production content, and record its successful smoke evidence. Know how any migration can be undone, or have the board's recorded acceptance that it cannot be undone. This site is static; unexpected data/migration work must go back to the Product Owner.
- Use a new, isolated checkout; leave shared work intact. Substitute the actual values for placeholders. Never delete production data, storage or backups.
- Run steps in order. Any command failure, conflict or unexpected output means stop immediately and report; do not improvise a repair.

## Steps

1. Before Mike merges the release, check access and record the production baseline in the release issue comment. Run these commands in a dedicated Bash terminal.

   ```bash
   bash
   set -euo pipefail
   gh api /installation/repositories --jq '.total_count' >/dev/null
   rollback_work=$(mktemp -d)
   git clone https://github.com/30wop-labs/team-website "$rollback_work/site"
   cd "$rollback_work/site"
   test -z "$(git status --porcelain)"
   git rev-parse origin/main
   gh release list --repo 30wop-labs/team-website
   ```

   For an existing production version, verify the recorded previous tag resolves to current production `main`:

   ```bash
   baseline_ref='<previous release tag>'
   baseline_sha=$(git rev-parse "$baseline_ref^{commit}")
   test "$baseline_sha" = "$(git rev-parse origin/main)"
   printf 'Rollback baseline: %s %s\n' "$baseline_ref" "$baseline_sha"
   ```

   For the first release only, use this alternative:

   ```bash
   baseline_ref='first release: no previous production version'
   baseline_sha=$(git rev-parse origin/main)
   printf 'Rollback baseline: %s %s\n' "$baseline_ref" "$baseline_sha"
   ```

   Save the baseline and successful production smoke evidence in the release issue before Mike merges. Keep this checkout and these values available through the release observation window.

2. When rollback is triggered, immediately report URGENT with the failing release, trigger, time and evidence. Do not fix anything in production or change Pages settings. Refresh remote state and inspect the release commit. Confirm the recorded baseline is its production parent and no later changes reached `main`.

   ```bash
   git fetch origin --tags
   release_merge='<release merge SHA>'
   test "$(git rev-parse origin/main)" = "$release_merge"
   git show --no-patch --format='%H%n%P%n%s' "$release_merge"
   test "$(git rev-parse "$release_merge^1")" = "$baseline_sha"
   git switch -c 'rollback/<version>' origin/main
   test -z "$(git status --porcelain)"
   ```

3. Revert according to the inspected parent count. Run exactly one of these commands. A merge commit with two parents uses `-m 1` only after confirming the first parent is the recorded pre-release `main`. A squash/rebase commit with one parent uses plain revert. More than two parents, multiple release commits or an unclear baseline: stop and hand back.

   For two parents:

   ```bash
   git revert --no-edit -m 1 "$release_merge"
   ```

   For one parent:

   ```bash
   git revert --no-edit "$release_merge"
   ```

4. Confirm the result exactly restores the baseline tree, then push only the rollback branch and open an URGENT PR into `main`. Any diff means stop. Do not edit `.github/workflows/` even for rollback: if the revert would change those files, stop and ask Mike to prepare it. Inspect the changed-file list before pushing.

   ```bash
   git diff --exit-code "$baseline_sha" HEAD
   git diff --name-only origin/main HEAD
   ```

   Continue only if no workflow file is listed and the baseline comparison passed:

   ```bash
   git push -u origin 'rollback/<version>'
   cat > "$rollback_work/body.md" <<'BODY'
   URGENT — restore the previously approved production baseline.

   Bad release: <version>
   Release merge: <release merge SHA>
   Baseline: <previous release tag or first-release main SHA>
   Trigger and time: <failure and UTC time>
   Evidence: <public deployment/log links; no secrets>

   Mike must review and merge. Release engineer must not merge into main.
   BODY
   ```

   Replace the placeholders in the temporary body file with the recorded facts before creating the PR:

   ```bash
   gh pr create --repo 30wop-labs/team-website --base main --head 'rollback/<version>' --title 'URGENT: Roll back <version>' --body-file "$rollback_work/body.md"
   gh pr edit 'rollback/<version>' --repo 30wop-labs/team-website --add-reviewer mikecolbert
   ```

5. Post the rollback PR URL first in the URGENT issue comment and ask Mike to merge it. Preserve all checks and review requirements. Wait for Mike's merge and the matching successful GitHub Pages deployment. Never merge into `main` yourself, change Pages settings or edit `.github/workflows/`.

6. Run [smoke-test](smoke-test.md) against production after the revert deploy. Confirm both deployment SHA and restored content correspond to the baseline. Report whether service is restored. If the smoke test fails or deployment/rollback fails, escalate URGENT immediately; do not attempt another improvised fix.

## Expected results

The baseline is recorded before release. The revert PR restores that exact tree. Mike reviews and merges it; GitHub Actions deploys it. All five pages and key behavior pass the production smoke test, with the previous release's content restored. No production settings, data or checks are changed or bypassed.

## What to report

First line: rollback PR URL (before one exists, use the failed release URL). Use:

```text
URGENT — rolled back production
Bad release: <version>
Restored release: <previous release tag, or first-release main SHA>
Trigger: <what failed and when>
Restored and smoke test passed: yes / no
Logs: <deployment and smoke evidence links>
Next step: fix goes back to the Developer; redeploy needs board approval
```

Until restoration is verified, say “URGENT — rollback requested; awaiting Mike” rather than claiming rollback completed. Include baseline SHA, revert SHA, deployment link and any failed step.

## Stop and hand back

On any failure, conflict, missing baseline, later production commit, unexpected parent structure, workflow change or unclear restore result: stop, change nothing further, and immediately escalate URGENT to the Product Owner and Mike. Reassign the issue to the Product Owner as `todo`, reporting what failed and what is needed. Never force-push, reset a shared branch, merge into `main`, change Pages settings, delete production data, disable a check or fix application code. GitHub access failure: report “GitHub token missing or expired”; leave credential repair to Mike. Failed rollback or unrestored production must be escalated immediately, not left waiting silently.
