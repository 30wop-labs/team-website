"""Static checks for the site's HTML pages. Standard library only."""
import glob
import os
import sys
import unittest
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAV = ["index.html", "team.html", "projects.html", "privacy.html", "accessibility.html"]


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
                self.assertIn("default-src 'self'", p.src)
                self.assertIn("© 2026 30WOP-Labs", p.text)
                self.assertNotIn("a11y", p.text.lower())
                self.assertNotIn("<script>", p.src)
                for tag, a in p.attrs:
                    for key in ("href", "src"):
                        v = a.get(key)
                        if v and tag in ("a", "link", "script", "img"):
                            self.assertFalse(v.startswith(("http", "//", "/")), v)
                            self.assertNotIn("mailto:", v)
                            self.assertNotIn("tel:", v)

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

    def test_vendor_and_flags(self):
        for rel in ("assets/vendor/bootstrap/LICENSE", "assets/vendor/bootstrap/css/bootstrap.min.css",
                    "assets/vendor/bootstrap/js/bootstrap.bundle.min.js", ".nojekyll", "README.md"):
            self.assertTrue(os.path.exists(os.path.join(ROOT, rel)), rel)

    def test_nav_link_focus_ring_overrides_bootstrap(self):
        css = open(os.path.join(ROOT, "assets/css/site.css")).read()
        self.assertIn(".navbar .nav-link:focus-visible", css)

    def test_toggler_icon_is_same_origin(self):
        css = open(os.path.join(ROOT, "assets/css/site.css")).read()
        self.assertIn('--bs-navbar-toggler-icon-bg: url("../img/navbar-toggler.svg")', css)
        self.assertTrue(os.path.exists(os.path.join(ROOT, "assets/img/navbar-toggler.svg")))


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], "-v"])
