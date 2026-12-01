"""Static checks for the site's HTML pages. Standard library only."""
import glob
import os
import re
import sys
import unittest
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAV = ["index.html", "team.html", "projects.html", "privacy.html", "accessibility.html"]

# Only outbound links on the site: the project link (Story 3) and GitHub's privacy statement (Story 4).
ALLOWED_EXTERNAL = (
    "https://github.com/30wop-labs/team-website",
    "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
)
# Approved exception: the Accessibility Statement links to the public issues page.
ISSUES_URL = "https://github.com/30wop-labs/team-website/issues"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
        self.attrs = []
        self.first_focusable = None
        self.text = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append(tag)
        self.attrs.append((tag, a))
        if self.first_focusable is None and tag in ("a", "button"):
            self.first_focusable = a

    def handle_data(self, data):
        self.text += data


def load(path):
    p = Page()
    with open(path, encoding="utf-8") as f:
        src = f.read()
    p.feed(src)
    p.src = src
    return p


PAGES = sorted(glob.glob(os.path.join(ROOT, "*.html")))


class PageTests(unittest.TestCase):
    def test_pages_exist(self):
        self.assertIn(os.path.join(ROOT, "index.html"), PAGES)

    def test_every_page(self):
        for path in PAGES:
            p = load(path)
            name = os.path.basename(path)
            with self.subTest(page=name):
                self.assertIn('lang="en"', p.src)
                self.assertEqual(p.tags.count("h1"), 1)
                for t in ("header", "nav", "main", "footer"):
                    self.assertIn(t, p.tags)
                self.assertEqual(p.first_focusable.get("href"), "#main")
                self.assertIn("© 2026 30WOP-Labs", p.text)
                self.assertNotIn("a11y", p.text.lower())
                self.assertNotIn("<script>", p.src)
                for tag, a in p.attrs:
                    for key in ("href", "src"):
                        v = a.get(key)
                        if v and tag in ("a", "link", "script", "img"):
                            if tag == "a" and (v in ALLOWED_EXTERNAL
                                                   or (v == ISSUES_URL and name == "accessibility.html")):
                                continue
                            self.assertFalse(v.startswith(("http", "//", "/")), v)
                            self.assertNotIn("mailto:", v)
                            self.assertNotIn("tel:", v)

    def test_csp_meta_is_exact_and_first(self):
        want = "default-src 'self'; base-uri 'self'; form-action 'none'"
        for path in PAGES:
            p = load(path)
            with self.subTest(page=os.path.basename(path)):
                csp = [a for t, a in p.attrs
                       if t == "meta" and a.get("http-equiv", "").lower() == "content-security-policy"]
                self.assertEqual(len(csp), 1)
                self.assertEqual(csp[0]["content"], want)
                for part in ("default-src 'self'", "base-uri 'self'", "form-action 'none'"):
                    self.assertIn(part, csp[0]["content"])
                first = min(i for i, (t, a) in enumerate(p.attrs) if t in ("link", "script"))
                self.assertLess(p.attrs.index(("meta", csp[0])), first)

    def test_home(self):
        p = load(os.path.join(ROOT, "index.html"))
        hrefs = [a.get("href") for t, a in p.attrs if t == "a"]
        for n in NAV[1:]:
            self.assertIn(n, hrefs)
        self.assertIn("30WOP Labs", p.text)
        self.assertIn("AI agents", p.text)
        self.assertIn("Mike", p.text)
        toggle = [a for t, a in p.attrs if t == "button" and "navbar-toggler" in a.get("class", "")][0]
        self.assertEqual(toggle["aria-expanded"], "false")
        self.assertEqual(toggle["aria-controls"], "main-nav")
        self.assertEqual(p.src.count('aria-current="page"'), 1)

    def test_team(self):
        p = load(os.path.join(ROOT, "team.html"))
        cards = re.findall(r'<article[^>]*data-testid="member-card".*?</article>', p.src, re.S)
        self.assertEqual(len(cards), 7)
        titles = [re.search(r'class="team-role[^>]*>(.*?)</p>', c).group(1) for c in cards]
        self.assertEqual(titles, ["Human-in-the-loop", "Product Owner", "Developer", "Intern",
                                  "QA + Accessibility Tester", "Security Tester", "Release Engineer"])
        self.assertIn("<h2", cards[0])
        self.assertIn(">Mike</h2>", cards[0])
        self.assertNotIn("AI agent", cards[0])
        for c in cards[1:]:
            self.assertIn("AI agent", c)
            self.assertIn("<h2", c)
            bio = re.search(r"<p>(.*?)</p>", c, re.S).group(1)
            self.assertLessEqual(len(bio.split()), 50)
            self.assertIn(len(re.findall(r"<li>", c)), (3, 4, 5))
        for bad in ("mailto:", "tel:", "<form", "@", "gravatar"):
            self.assertNotIn(bad, p.src)
        self.assertEqual(p.src.count('aria-current="page"'), 1)
        self.assertIn('href="team.html" aria-current="page"', p.src)
        self.assertIn("Quinn Check", p.text)
        self.assertIn("\u201cWhat happens next?\u201d", p.text)

    def test_nav_and_footer_links_point_to_existing_pages(self):
        for name in NAV:
            self.assertIn(os.path.join(ROOT, name), PAGES, name + " is linked from the nav but missing")
        for path in PAGES:
            p = load(path)
            for tag, a in p.attrs:
                href = a.get("href") if tag == "a" else None
                if href and not href.startswith(("http", "#")):
                    with self.subTest(page=os.path.basename(path), href=href):
                        self.assertTrue(os.path.exists(os.path.join(ROOT, href.split("#")[0])), href)

    def test_accessibility_statement(self):
        p = load(os.path.join(ROOT, "accessibility.html"))
        for text in ("WCAG) 2.2 at Level AA", "axe-core", "Lighthouse", "keyboard", "screen-reader",
                     "Known limitations", "Last updated", "Feedback", "free GitHub account", "public"):
            self.assertIn(text, p.text)
        self.assertIn('href="%s"' % ISSUES_URL, p.src)
        for bad in ("mailto:", "tel:", "<form", "@"):
            self.assertNotIn(bad, p.src)
        self.assertIn('href="accessibility.html" aria-current="page"', p.src)
        self.assertEqual(p.src.count('aria-current="page"'), 1)

    def test_privacy(self):
        p = load(os.path.join(ROOT, "privacy.html"))
        text = " ".join(p.text.split())
        self.assertIn("collects no personal data", text)
        for w in ("cookies", "analytics", "trackers", "forms", "third-party scripts"):
            self.assertIn(w, text)
        self.assertIn("GitHub Pages", text)
        self.assertIn("IP address", text)
        self.assertIn("laws of Iowa, United States", text)
        self.assertRegex(text, r"Last updated: \d{1,2} \w+ \d{4}")
        hrefs = [a.get("href") for t, a in p.attrs if t == "a"]
        self.assertIn("https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement", hrefs)
        self.assertEqual(p.tags.count("h1"), 1)
        self.assertGreaterEqual(p.tags.count("h2"), 3)
        for bad in ("mailto:", "tel:", "<form", "<script", "cookie banner", "localStorage", "sessionStorage"):
            self.assertNotIn(bad, p.src.replace('<script src="assets/vendor/bootstrap/js/bootstrap.bundle.min.js"></script>', ""))
        self.assertEqual(p.src.count('aria-current="page"'), 1)
        self.assertIn('href="privacy.html" aria-current="page"', p.src)

    def test_vendor_and_flags(self):
        for rel in ("assets/vendor/bootstrap/LICENSE", "assets/vendor/bootstrap/css/bootstrap.min.css",
                    "assets/vendor/bootstrap/js/bootstrap.bundle.min.js", ".nojekyll", "README.md"):
            self.assertTrue(os.path.exists(os.path.join(ROOT, rel)), rel)

    def test_nav_link_focus_ring_overrides_bootstrap(self):
        css = open(os.path.join(ROOT, "assets/css/site.css")).read()
        self.assertIn(".navbar .nav-link:focus-visible", css)

    def test_forced_colors_toggler_and_target_size(self):
        css = open(os.path.join(ROOT, "assets/css/site.css")).read()
        self.assertRegex(css, r"@media \(forced-colors: active\)\s*\{\s*\.navbar\s*\{[^}]*Canvas[^}]*\}[^@]*\.navbar-toggler-icon[^}]*CanvasText")
        self.assertRegex(css, r"@media \(forced-colors: active\)[^@]*\.navbar \.navbar-brand,\s*\.navbar \.nav-link,[^}]*\{[^}]*color:\s*CanvasText")
        self.assertRegex(css, r"\.card-text a\s*\{[^}]*min-height: 24px")

    def test_favicon_is_same_origin_relative(self):
        html = open(os.path.join(ROOT, 'index.html')).read()
        self.assertIn('<link rel="icon" href="assets/img/favicon.svg"', html)
        self.assertTrue(os.path.exists(os.path.join(ROOT, 'assets/img/favicon.svg')))

    def test_toggler_icon_is_same_origin(self):
        css = open(os.path.join(ROOT, "assets/css/navbar-icon.css")).read()
        self.assertIn('background-image: url("../img/navbar-toggler.svg")', css)
        self.assertIn("--bs-navbar-toggler-icon-bg: none", css)
        self.assertTrue(os.path.exists(os.path.join(ROOT, "assets/img/navbar-toggler.svg")))

    def test_no_data_uri_image_is_requested_by_site_styles(self):
        # Bootstrap's own toggler icon is a data: URI that the self-only CSP blocks; the icon sheet must be
        # linked before Bootstrap on every page so it is requested first and wins on specificity.
        for page in PAGES:
            html = open(os.path.join(ROOT, page)).read()
            icon = html.index('<link rel="stylesheet" href="assets/css/navbar-icon.css">')
            bootstrap = html.index('href="assets/vendor/bootstrap/css/bootstrap.min.css"')
            self.assertLess(icon, bootstrap, page)
        for name in ("navbar-icon.css", "site.css"):
            css = open(os.path.join(ROOT, "assets/css", name)).read()
            self.assertNotIn("url(data:", css.replace('"', "").replace("'", ""), name)

    def test_footer_link_contrast_meets_aa(self):
        css = open(os.path.join(ROOT, "assets/css/site.css")).read()
        fg = re.search(r"footer a \{[^}]*?color:\s*(#[0-9a-fA-F]{6})", css).group(1)

        def lum(h):
            c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

        hi, lo = sorted((lum(fg), lum("#f8f9fa")), reverse=True)
        self.assertGreaterEqual((hi + 0.05) / (lo + 0.05), 4.5)


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], "-v"])
