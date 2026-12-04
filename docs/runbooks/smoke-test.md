# Smoke test

## Purpose

Confirm a deployed site serves its five pages and key behavior. There is no application health endpoint on this static site; page availability and the functional checks below are its health check.

## When to use

After every preview, local staging rehearsal, production Pages deploy, and rollback. For production, wait for Mike's merge and a successful GitHub Pages deployment of that exact commit before testing https://30wop-labs.github.io/team-website/.

## Before you start

- Have the assigned release/PR URL, version, deployed commit and release issue's exact expected content (for example the Projects completion date and text).
- Have Python 3, Node.js/npm, and a desktop browser. Use a clean browser context without extensions. Browser checks are required in Chromium and WebKit for staging; use both for this procedure.
- Confirm the deploy result and deployed SHA from GitHub, using your configured GitHub access. For production, the board approved this specific release, both tester reports cover it, Mike merged it, and a rollback baseline is recorded. The Release engineer never merges into `main`.
- Browser installation uses an isolated `$smoke_tools/browsers` directory through exported `PLAYWRIGHT_BROWSERS_PATH`; retain that setting for subsequent browser commands.
- Run steps in order. Replace placeholders before executing. Stop on any failure or unexpected output; do not edit site code or weaken checks.

## Steps

1. For production, check access and inspect the release PR merge commit and Pages run. Replace the number and run ID with the release's actual values. A successful unrelated run is not evidence of deployment.

   ```bash
   gh api /installation/repositories --jq '.total_count' >/dev/null
   gh pr view <release-pr-number> --repo 30wop-labs/team-website --json url,state,mergedAt,mergeCommit
   gh run view <pages-run-id> --repo 30wop-labs/team-website --json url,headSha,status,conclusion
   ```

   For a preview or staging, record its own deploy evidence and exact commit instead.

2. In a dedicated Bash terminal, set the environment URL. Production uses the value below; for a preview use its assigned URL, or for local staging use the `staging_base` URL configured once in deploy-staging step 1 (default `http://127.0.0.1:8090/`), setting `export smoke_base="$staging_base"` instead of the production assignment below. Always include the trailing slash and quote URLs, including any query string containing `?`.

   ```bash
   bash
   set -euo pipefail
   export smoke_base='https://30wop-labs.github.io/team-website/'
   python3 - <<'PY'
   import os, urllib.request
   base = os.environ['smoke_base']
   for page in ['index.html', 'team.html', 'projects.html', 'privacy.html', 'accessibility.html']:
       url = base + page
       with urllib.request.urlopen(url, timeout=30) as response:
           print(response.status, response.url)
           assert response.status == 200, url
           assert response.url == url, 'Unexpected redirect: ' + response.url
   PY
   ```

3. Set up browser inspection outside the repository. If using staging's dedicated tools directory, reuse that installation instead of reinstalling. This setup does not change repository files.

   ```bash
   smoke_tools=$(mktemp -d)
   export PLAYWRIGHT_BROWSERS_PATH="$smoke_tools/browsers"
   npm install --prefix "$smoke_tools" playwright@1.65.2
   "$smoke_tools/node_modules/.bin/playwright" install chromium webkit
   "$smoke_tools/node_modules/.bin/playwright" open --browser chromium "$smoke_base"
   ```

   Inspect the Chromium window, then close it and repeat in WebKit:

   ```bash
   "$smoke_tools/node_modules/.bin/playwright" open --browser webkit "$smoke_base"
   ```

4. In each browser, open developer tools before navigating. Enable preserved Console and Network logs; clear them before each page. Load Home (`index.html`), Team (`team.html`), Projects (`projects.html`), Privacy (`privacy.html`), and Accessibility (`accessibility.html`). Confirm visible content, HTTP 200 for each document, and successful same-origin asset responses. Do not treat the HTTP command alone as a functional pass.

5. On each page, click every main navigation and footer link; verify the expected page loads, correct title/content appears, and the current-page marker follows it. At mobile width (360 CSS pixels), open the menu, confirm links become visible, follow a link, then verify the menu also responds to keyboard activation. Confirm the release issue's exact expected user-facing content, including Projects completion text/date when specified. Record the observed value, not just “looks right.”

6. This console/CSP check is screenshot-free: do not capture screenshots during this pass. Review Console and Network for every page after it settles: no console errors, uncaught errors, CSP violations, failed asset requests or automatic requests to another domain. Static outbound links may exist; inspect their destination without following them during the same-origin check. A deliberate outbound navigation is separate from automatic site traffic. Record console/network evidence for both browsers. Any unexplained error is failure; do not filter or suppress it.

## Expected results

All five pages return HTTP 200 at the intended URL. Main and footer links navigate correctly, the mobile menu opens, and expected release content is present. Console and CSP errors are absent; automatic site requests stay on the site's origin and succeed. The checked deployment matches the approved commit. HTTP 200 alone does not establish PASS.

## What to report

First line: PR or release URL. Include environment and URL, version and deployed SHA, deployment/log link, time, per-page HTTP result, browser results for navigation/footer/mobile menu, observed release-time content, console/CSP/network findings and evidence links. State smoke test PASS or FAIL explicitly. For local staging say that this is local evidence, not a separate hosted staging deployment.

## Stop and hand back

If any step fails or output is unexpected, stop and change nothing further. Report the failed step and sanitized evidence, then reassign to the Product Owner as `todo`. Do not fix application code, skip checks, change Pages settings or `.github/workflows/`. For a production failure, immediately start [rollback](rollback.md) without waiting for new approval, and mark the report URGENT. If rollback cannot restore service, escalate URGENT immediately. GitHub access failure: report “GitHub token missing or expired” and leave repair to Mike.
