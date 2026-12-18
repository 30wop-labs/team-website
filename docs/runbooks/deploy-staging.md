# Deploy staging

## Purpose

Rehearse the approved release of this static GitHub Pages site. There is no separate staging server: staging means serving a clean copy of `develop` at the release commit locally. This does not deploy production.

## When to use

When the Product Owner assigns a release, before opening its release PR into `main`.

## Before you start

Run one environment preflight per release task and record the results in one table; do not open a duplicate probe issue for the same variables or tools. If another task holds the shared checkout, use a fresh clone or isolated worktree; do not stage or clean its files.

- For a documentation PR rehearsal, use the assigned PR head and report rehearsal evidence only; production approval and release tester prerequisites below apply to real releases.
- Board approval for this specific release is linked in the release issue. QA + Accessibility and Security have both passed the exact release commit; no later commits exist.
- Before merging the release PR, verify that its source tree is the exact full SHA approved by the board and passed by both QA and Security. If the head or tree differs, stop before merge/deploy; obtain fresh QA and Security passes on the new SHA and renewed board acceptance.
- Record the rollback baseline using [rollback](rollback.md) before Mike merges. Any migration must have a tested undo or explicit board acceptance.
- Have your configured GitHub access, Git, Python 3, Node.js with npm, and Chrome available. These tests use Chrome as their Chromium engine and Playwright WebKit.
- Browser downloads are isolated in `$staging_work/browsers`; export `PLAYWRIGHT_BROWSERS_PATH` before installation and keep it set for every later browser command.
- Every step, including the smoke procedure linked below, must run in one persistent interactive Bash session.
- Commands require Bash with history expansion disabled using `set +H`, because later steps record background PIDs using `$!`.
- Use a dedicated terminal and a new, unused checkout directory. Replace `<version>` and `<release commit>` with the assigned version and full commit SHA. Do not modify a shared checkout.
- The staging port (default 8090) and fixed test ports 8058, 8057, 8196, 8195 and 18208 must be free. Existing test scripts use those fixed ports; do not stop someone else's servers. Evidence directories below must be new or reserved for this run; preserve earlier evidence.
- Run numbered steps in order. Any failed command or unexpected output means stop immediately; do not continue with another command or fix site/test code.

## Steps

1. Check access, clone into a new temporary location, and verify the clean checkout matches the supplied full release commit. For a real release, the supplied commit must be the approved `develop` commit; confirm that in the release issue before starting. For a documentation PR rehearsal only, use its full head SHA as `<release commit>` and fetch the PR head as shown below. Rehearsal does not authorize a release. Run in a dedicated Bash shell so failures stop the sequence.

   ```bash
   bash
   set +H
   set -euo pipefail
   gh api /installation/repositories --jq '.total_count' >/dev/null
   export staging_port=8090
   export staging_base="http://127.0.0.1:${staging_port}/"
   export staging_work=$(mktemp -d)
   git clone https://github.com/30wop-labs/team-website "$staging_work/site"
   cd "$staging_work/site"
   release_commit='<release commit>'
   # PR-head rehearsal only: replace <number> and run before switching:
   # git fetch origin pull/<number>/head
   git switch --detach "$release_commit"
   test -z "$(git status --porcelain)"
   test "$(git rev-parse HEAD)" = "$release_commit"
   git rev-parse HEAD
   ```

2. Install test dependencies outside the checkout, including browsers. Chrome must already be installed; do not replace a managed Chrome installation. The existing tests launch it using `channel: 'chrome'`.

   ```bash
   mkdir "$staging_work/tools"
   npm install --prefix "$staging_work/tools" playwright@1.65.2 axe-core@4.14.1
   export PLAYWRIGHT_BROWSERS_PATH="$staging_work/browsers"
   export NODE_PATH="$staging_work/tools/node_modules"
   "$staging_work/tools/node_modules/.bin/playwright" install chromium webkit
   mkdir -p /tmp/wop63-evidence /tmp/wop67-evidence /tmp/wop71-evidence
   mkdir -p /tmp/wop75-evidence /tmp/wop95-evidence /tmp/wop108-evidence
   ```

3. Check every required port before starting any server. A failed bind means stop and hand back; never stop the existing listener or substitute another port during the run. Then serve the release on the configured loopback port. Keep this dedicated terminal open; the server runs in the background with the compatibility servers.

   ```bash
   python3 - <<'PYPORT'
   import os, socket
   for port in [int(os.environ['staging_port']), 8057, 8058, 8195, 8196, 18208]:
       with socket.socket() as listener:
           listener.bind(('127.0.0.1', port))
       print(f'Port {port}: free')
   PYPORT
   server_pids=()
   python3 -m http.server "$staging_port" --bind 127.0.0.1 >"$staging_work/staging-server.log" 2>&1 &
   server_pids+=("$!")
   sleep 1
   kill -0 "${server_pids[0]}"
   ```

4. In the same terminal, create a serving directory outside the checkout for the tests' `/team-website/` paths. Start compatibility servers for the fixed URLs in the existing scripts. Stop if any server exits or a port is occupied; never silently reuse an existing listener.

   ```bash
   mkdir "$staging_work/subpath"
   ln -s "$PWD" "$staging_work/subpath/team-website"
   for port in 8058 8196; do
     python3 -m http.server "$port" --bind 127.0.0.1 --directory "$PWD" >"$staging_work/server-$port.log" 2>&1 &
     server_pids+=("$!")
   done
   for port in 8057 8195 18208; do
     python3 -m http.server "$port" --bind 127.0.0.1 --directory "$staging_work/subpath" >"$staging_work/server-$port.log" 2>&1 &
     server_pids+=("$!")
   done
   sleep 1
   for pid in "${server_pids[@]}"; do kill -0 "$pid"; done
   ```

   The accessibility test appends both root and `team-website/` paths. Use the site root for its root variant: serve the checkout root as well as the subpath in the same temporary serving directory:

   ```bash
   for item in index.html team.html projects.html privacy.html accessibility.html assets; do
     ln -s "$PWD/$item" "$staging_work/subpath/$item"
   done
   export QA_BASE='http://127.0.0.1:18208/'
   export QA_OUT='/tmp/wop108-evidence'
   ```

5. Run the static check and every browser suite without editing them. Every `*.e2e.cjs` currently runs both Chromium (Chrome) and WebKit internally; `privacy` and `forced-colors` start their own ephemeral servers. Review all output and generated JSON, including assertion failures, reported failed checks, axe violations, console and CSP errors; each suite must exit 0, and only the exact WebKit screenshot stylesheet message documented under Expected results is allowed. Stop at the first failure. Other `*.qa.cjs` files are historical evidence helpers, not the assigned `*.e2e.cjs` suite.

   ```bash
   python3 tests/check_pages.py
   for suite in tests/*.e2e.cjs; do
     printf 'Running %s\n' "$suite"
     node "$suite"
     printf 'Review output and evidence now. Type PASS only for exit 0 and no errors except the exact allowed WebKit screenshot stylesheet message: '
     read -r suite_result
     test "$suite_result" = PASS
   done
   ```

6. Run [smoke-test](smoke-test.md) with `smoke_base="$staging_base"` (the URL configured in step 1). Follow its extraction command from this clean checkout to write the marked JavaScript block to "$staging_work/smoke.cjs", check it is non-empty and run `node --check` before executing it. Run its automated, screenshot-free Playwright check in Chromium and WebKit for Home, Team, Projects, Privacy and Accessibility. Reuse the staging tools and browser path as documented there. Confirm the release issue's expected content and all listed behavior. Record each engine's result. The local site has no backend health endpoint; the five HTTP responses and functional checks are its health check.

7. Stop only the temporary servers you started. Keep logs and evidence for the handoff. Confirm the checkout is unchanged.

   ```bash
   kill "${server_pids[@]}"
   git status --porcelain
   python3 - <<'PYCLEAN'
   import os, socket, time
   ports = [int(os.environ['staging_port']), 8057, 8058, 8195, 8196, 18208]
   deadline = time.monotonic() + 30
   while True:
       busy = []
       for port in ports:
           with socket.socket() as listener:
               listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
               try:
                   listener.bind(('127.0.0.1', port))
               except OSError:
                   busy.append(port)
       if not busy:
           print('All rehearsal ports free:', ports)
           break
       if time.monotonic() >= deadline:
           import subprocess
           for port in busy:
               subprocess.run(['lsof', '-nP', '-iTCP:' + str(port), '-sTCP:LISTEN'], check=False)
           raise SystemExit(f'Ports still unavailable after 30 seconds: {busy}; report visible owners, never stop them')
       time.sleep(0.25)
   PYCLEAN
   ```

## Expected results

The recorded HEAD equals the supplied commit (the approved `develop` commit for a release, or the PR head for a documentation rehearsal); the checkout stays clean. The static check passes only when `python3 tests/check_pages.py` exits 0 and ends with `OK` (15 tests on the current PR head). Known `ResourceWarning: unclosed file` lines pointing into `tests/check_pages.py` itself are allowed with that pass signal; they come from the existing test script opening files. Any `FAIL`, `ERROR`, traceback outside those warnings, or non-zero exit is a failure: stop and hand back. Do not edit or suppress the tests. Each `tests/*.e2e.cjs` passes with exit code 0; its own error guard decides. Evidence may contain only this exact WebKit message during screenshot capture: "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' appears in neither the style-src directive nor the default-src directive of the Content Security Policy." Playwright screenshot style injection causes this known artifact. Any other console, page or CSP error, any failed check, or a non-zero exit fails: stop and hand back. All five pages respond 200 and pass the smoke procedure at `$staging_base` (default `http://127.0.0.1:8090/`). No production configuration changes occur.

## What to report

First line: release PR URL (or the release URL if already available). Include version, full release SHA, board approval link, both tester report links, local staging URL and its local-only limitation, static and per-suite/browser results, five-page smoke result, evidence/log links, rollback baseline and any failures. Do not open the release PR until staging passes; when reporting a failure before that PR exists, put the assigned release issue URL first and state that no release PR exists yet.

## Stop and hand back

On any failure, occupied port, unexpected checkout state, missing dependency/access, stale approval or tester report, new commit, or missing rollback baseline: stop, change nothing further, and report the exact failed step with sanitized logs. Reassign the issue to the Product Owner as `todo`. Do not fix code, alter tests, skip a check, change Pages settings or edit `.github/workflows/`. GitHub access failure: report “GitHub token missing or expired”; leave credential repair to Mike. A production outage or failed rollback requires an URGENT report.
