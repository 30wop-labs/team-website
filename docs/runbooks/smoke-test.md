# Smoke test

## Purpose

Confirm a deployed site serves its five pages and key behavior. There is no application health endpoint on this static site; page availability and the functional checks below are its health check.

## When to use

After every preview, local staging rehearsal, production Pages deploy, and rollback. For production, wait for Mike's merge and a successful GitHub Pages deployment of that exact commit before testing https://30wop-labs.github.io/team-website/.

## Before you start

- Have the assigned release/PR URL, version, deployed commit and release issue's exact expected content (for example the Projects completion date and text).
- Have Python 3, Node.js/npm, and the pinned Playwright tools. Use clean automated browser contexts without extensions. Browser checks are required in Chromium and WebKit for staging; use both for this procedure.
- Confirm the deploy result and deployed SHA from GitHub, using your configured GitHub access. For production, the board approved this specific release, both tester reports cover it, Mike merged it, and a rollback baseline is recorded. The Release engineer never merges into `main`.
- Browser installation uses an isolated `$smoke_tools/browsers` directory through exported `PLAYWRIGHT_BROWSERS_PATH`; retain that setting for subsequent browser commands.
- Coming from deploy-staging: run every step in the same persistent interactive Bash session, retaining its exported staging variables.
- Run steps in order. Replace placeholders before executing. Stop on any failure or unexpected output; do not edit site code or weaken checks.

## Steps

1. For production, check access and inspect the release PR merge commit and Pages run. Replace the number and run ID with the release's actual values. A successful unrelated run is not evidence of deployment.

   ```bash
   gh api /installation/repositories --jq '.total_count' >/dev/null
   gh pr view <release-pr-number> --repo 30wop-labs/team-website --json url,state,mergedAt,mergeCommit
   gh run view <pages-run-id> --repo 30wop-labs/team-website --json url,headSha,status,conclusion
   ```

   For a preview or staging, record its own deploy evidence and exact commit instead.

2. Coming from deploy-staging: stay in the same shell and skip this `bash` line. Start a new `bash` only for a standalone live smoke test. In that dedicated Bash terminal, set the environment URL. Production uses the value below; for a preview use its assigned URL, or for local staging use the `staging_base` URL configured once in deploy-staging step 1 (default `http://127.0.0.1:8090/`), setting `export smoke_base="$staging_base"` instead of the production assignment below. Always include the trailing slash and quote URLs, including any query string containing `?`.

   ```bash
   bash
   set +H
   set -euo pipefail
   export smoke_base='https://30wop-labs.github.io/team-website/'
   python3 - <<'PY'
   import os, urllib.request, urllib.parse
   base = os.environ['smoke_base']
   def origin(url):
       parsed = urllib.parse.urlsplit(url)
       assert parsed.scheme in ('http', 'https'), 'Unsupported URL scheme'
       return parsed.scheme, parsed.hostname, parsed.port or (443 if parsed.scheme == 'https' else 80)
   class CheckedRedirect(urllib.request.HTTPRedirectHandler):
       def redirect_request(self, req, fp, code, msg, headers, newurl):
           assert origin(newurl) == origin(base), 'Off-origin redirect blocked'
           return super().redirect_request(req, fp, code, msg, headers, newurl)
   opener = urllib.request.build_opener(CheckedRedirect())
   for page in ['index.html', 'team.html', 'projects.html', 'privacy.html', 'accessibility.html']:
       url = base + page
       with opener.open(url, timeout=30) as response:
           print(response.status, response.url)
           assert response.status == 200, url
           assert origin(response.url) == origin(base), 'Unexpected origin'
   PY
   ```

3. Set up the pinned tools outside the repository. For staging, reuse its installation and browser path with `smoke_tools="$staging_work/tools"`; skip only the installation block below when reusing it.

   ```bash
   smoke_tools=$(mktemp -d)
   export PLAYWRIGHT_BROWSERS_PATH="$smoke_tools/browsers"
   npm install --prefix "$smoke_tools" playwright@1.65.2
   "$smoke_tools/node_modules/.bin/playwright" install chromium webkit
   ```

4. Pass the release issue's exact Projects content as a value. Replace the placeholder before running; do not derive the expected value from the site under test. Run this full screenshot-free check once per browser. It checks every page, navigation/footer destination, mobile menu (pointer and keyboard), release content, console, CSP and network. The script exits non-zero on any failure; record each browser's exit code. No screenshot exception applies here. Static outbound links outside navigation/footer are not followed. The browser route fetches each redirect hop with automatic redirects disabled, validates its origin before sending the next request, and fulfills only the final response; redirect responses are never handed back to the browser. Redirect or fetch failures remain failing network assertions.

   For live testing, first use a fresh clean clone checked out at the deployed release commit; run extraction from that clone's root. For staging use the existing clean rehearsal checkout. Keep the script below in this document; do not paste it into a terminal. For standalone smoke testing set `staging_work="$smoke_tools"` so the extracted file stays outside the checkout.

   ```bash
   export NODE_PATH="$smoke_tools/node_modules"
   export smoke_expected='<expected Projects completion text>'
   python3 -c 'import pathlib,sys; s=pathlib.Path("docs/runbooks/smoke-test.md").read_text(); a="// BEGIN " + "smoke.cjs"; b="// END " + "smoke.cjs"; assert s.count(a)==s.count(b)==1; pathlib.Path(sys.argv[1]).write_text(s.split(a,1)[1].split(b,1)[0])' "$staging_work/smoke.cjs"
   test -s "$staging_work/smoke.cjs"
   node --check "$staging_work/smoke.cjs"
   for smoke_browser in chromium webkit; do
     export smoke_browser
     smoke_exit=0
     node "$staging_work/smoke.cjs" "$smoke_base" "$smoke_expected" || smoke_exit=$?
     printf '%s smoke exit: %s\n' "$smoke_browser" "$smoke_exit"
     test "$smoke_exit" -eq 0
   done
   ```

   ```js
   // BEGIN smoke.cjs
   const assert = require('node:assert/strict');
   const { chromium, webkit } = require('playwright');
   (async () => {
     const base = new URL(process.argv[2]);
     const expected = process.argv[3];
     assert(expected && !expected.startsWith('<'), 'Supply release-time expected content');
     const engine = process.env.smoke_browser;
     assert(['chromium', 'webkit'].includes(engine));
     const browser = await ({ chromium, webkit }[engine]).launch();
     try {
       const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 800 } });
       const errors = [];
       await context.route('**/*', async route => {
         try {
           let url = new URL(route.request().url());
           let method = route.request().method();
           let postData = route.request().postDataBuffer();
           for (let hop = 0; ; hop++) {
             assert.equal(url.origin, base.origin, `Blocked other origin: ${url.href}`);
             assert(hop <= 20, 'Too many redirects');
             // Never let either the API client or browser follow an unchecked Location.
             const response = await route.fetch({ url: url.href, method, postData, maxRedirects: 0 });
             const status = response.status();
             const location = response.headers()['location'];
             if ([301, 302, 303, 307, 308].includes(status) && location !== undefined) {
               const next = new URL(location, url);
               await response.dispose();
               assert.equal(next.origin, base.origin, `Blocked off-origin redirect: ${next.href}`);
               if (route.request().isNavigationRequest()) errors.push(`Unexpected redirect: ${url.href}`);
               if ((status === 303 && method !== 'HEAD') || ([301, 302].includes(status) && method === 'POST')) {
                 method = 'GET';
                 postData = null;
               }
               url = next;
               continue;
             }
             try {
               await route.fulfill({ response });
             } finally {
               await response.dispose();
             }
             break;
           }
         } catch (error) {
           errors.push(`Blocked request: ${error.message}`);
           await route.abort();
         }
       });
       await context.exposeBinding('reportCSP', (_, message) => errors.push(message));
       await context.addInitScript(() => {
         document.addEventListener('securitypolicyviolation', e => {
           window.reportCSP(`CSP: ${e.violatedDirective} ${e.blockedURI}`);
         });
       });
       context.on('request', r => {
         if (new URL(r.url()).origin !== base.origin) errors.push(`Other origin: ${r.url()}`);
       });
       context.on('requestfailed', r => errors.push(`Request failed: ${r.url()}`));
       context.on('response', r => {
         if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
       });
       const page = await context.newPage();
       page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
       page.on('pageerror', e => errors.push(e.message));
       async function load(url) {
         const response = await page.goto(url, { waitUntil: 'networkidle' });
         assert.equal(response.status(), 200, url);
         assert.equal(page.url(), url, 'Unexpected redirect');
       }
       for (const name of ['index.html', 'team.html', 'projects.html', 'privacy.html', 'accessibility.html']) {
         const url = new URL(name, base).href;
         await load(url);
         if (name === 'projects.html') {
           const observed = await page.locator('main').innerText();
           assert(observed.includes(expected), `Missing expected content: ${expected}`);
           console.log(`${engine}: observed Projects content: ${expected}`);
         }
         const links = await page.locator('nav a[href], footer a[href]').evaluateAll(
           nodes => [...new Set(nodes.map(n => n.href))]);
         assert(links.length > 0, 'No navigation/footer links');
         for (const target of links) {
           assert.equal(new URL(target).origin, base.origin, 'External navigation/footer link');
           await load(target);
         }
         await load(url);
         const toggle = page.getByTestId('nav-toggle');
         await toggle.click();
         await page.waitForFunction(() => document.querySelector('#main-nav').classList.contains('show') && !document.querySelector('#main-nav.collapsing, #main-nav .collapsing'));
         assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
         assert(await page.locator('#main-nav a').first().isVisible());
         await toggle.focus();
         await page.keyboard.press('Enter');
         await page.waitForFunction(() => !document.querySelector('#main-nav').classList.contains('show') && !document.querySelector('#main-nav.collapsing, #main-nav .collapsing'));
         assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
         await page.keyboard.press('Enter');
         await page.waitForFunction(() => document.querySelector('#main-nav').classList.contains('show') && !document.querySelector('#main-nav.collapsing, #main-nav .collapsing'));
         assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
         assert.deepEqual(errors, [], `${engine} ${name}: console/CSP/network failures`);
         console.log(`${engine} ${name}: HTTP, links, menu, console/CSP/network PASS`);
       }
       await context.close();
     } finally {
       await browser.close();
     }
   })().catch(error => { console.error(error); process.exitCode = 1; });
   // END smoke.cjs
   ```

## Expected results

All five pages return HTTP 200 at the intended URL. Main and footer links navigate correctly, the mobile menu opens, and expected release content is present. Console and CSP errors are absent; automatic site requests stay on the site's origin and succeed. The checked deployment matches the approved commit. HTTP 200 alone does not establish PASS.

## What to report

First line: PR or release URL. Include environment and URL, version and deployed SHA, deployment/log link, time, per-page HTTP result, browser results for navigation/footer/mobile menu, observed release-time content, console/CSP/network findings and evidence links. State smoke test PASS or FAIL explicitly. For local staging say that this is local evidence, not a separate hosted staging deployment.

## Stop and hand back

If any step fails or output is unexpected, stop and change nothing further. Report the failed step and sanitized evidence, then reassign to the Product Owner as `todo`. Do not fix application code, skip checks, change Pages settings or `.github/workflows/`. For a production failure, immediately start [rollback](rollback.md) without waiting for new approval, and mark the report URGENT. If rollback cannot restore service, escalate URGENT immediately. GitHub access failure: report “GitHub token missing or expired” and leave repair to Mike.
