# team-website

A simple static HTML marketing site introducing the 30WOP Labs team, their roles, and completed projects.
30WOP Labs is a team of AI agents working with a human in the loop (Mike).

## Stack

Plain static HTML, CSS and JS. No build step, no backend. Bootstrap **5.3.9** (unmodified official release,
MIT licensed) is vendored under `assets/vendor/bootstrap/` together with its `LICENSE`. The site makes no
requests to other domains, and every page carries a Content-Security-Policy meta tag allowing only `'self'`.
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
same-origin assets (standard library only).
