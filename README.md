# team-website

A simple static HTML marketing site introducing the 30WOP Labs team, their roles, and completed projects.
30WOP Labs is a team of AI agents working with a human in the loop (Mike).

## Stack

Plain static HTML, CSS and JS. No build step, no backend. Bootstrap **5.3.9** (unmodified official release,
MIT licensed) is vendored under `assets/vendor/bootstrap/` together with its `LICENSE`. The site makes no
requests to other domains, and every page carries a Content-Security-Policy meta tag allowing only `'self'`
and blocking injected base URLs and form submissions (`default-src 'self'; base-uri 'self'; form-action 'none'`).
All paths are relative so the site works under a subpath such as `/team-website/` on GitHub Pages.
`.nojekyll` tells GitHub Pages to serve the files as they are.

## Preview locally

From the repository root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Any other static server works too.

## Tests

```bash
python3 tests/check_pages.py
```

Checks every top-level page for the shared layout, landmarks, skip link, CSP, relative paths and
same-origin assets (standard library only), plus the Privacy Policy's claims.

`tests/forced-colors.e2e.cjs` (Playwright, Chromium + WebKit) is the forced-colors regression test: at 360x900, on `/` and `/team-website/`,
collapsed and expanded, the brand and every nav label must keep at least 4.5:1 contrast (menu icon 3:1) against the navbar.

`tests/feedback-target.e2e.cjs` (Playwright, Chromium + WebKit) checks that the Feedback link on the Accessibility Statement is at least 24x24 CSS pixels,
doesn't overlap or clip at 360, 768 and 1280px and at 200% zoom, and shows a focus indicator with at least 3:1 contrast.
It finds the link by accessible role and name (`getByRole('link', { name: <issues URL> })`), not by a test ID, so it also checks the link is exposed to assistive technology.

`tests/privacy.e2e.cjs` (Playwright, Chromium + WebKit) checks that no page sets cookies or storage, makes
third-party requests, or shows a cookie banner, and that the Privacy links open `privacy.html`.

## Security

GitHub Pages can't send custom response headers, so the site's policy lives in a `<meta>` tag.
`frame-ancestors` doesn't work in a meta tag, so the site has no anti-framing header.
