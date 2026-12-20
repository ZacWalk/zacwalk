import json
import re
import unittest
from datetime import datetime
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

from flask import render_template

from web.main import app


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: set[str] = set()
        self.ids: set[str] = set()
        self.images: list[dict[str, str | None]] = []
        self.code_blocks: list[str] = []
        self._preformatted: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if identifier := attributes.get("id"):
            self.ids.add(identifier)
        if tag == "a" and (href := attributes.get("href")):
            self.links.add(href)
        if tag == "img":
            self.images.append(attributes)
        if tag == "pre":
            self._preformatted = []

    def handle_data(self, data: str) -> None:
        if self._preformatted is not None:
            self._preformatted.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "pre" and self._preformatted is not None:
            self.code_blocks.append("".join(self._preformatted))
            self._preformatted = None


class ContentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = app.test_client()
        cls.response = cls.client.get("/")
        cls.page = PageParser()
        cls.page.feed(cls.response.get_data(as_text=True))

    def test_home_renders(self) -> None:
        self.assertEqual(self.response.status_code, 200)

    def test_project_themes_and_navigation_follow_the_requested_order(self) -> None:
        expected = [
            ("theme-photos", "Photos & video"),
            ("theme-win32", "Desktop apps"),
            ("theme-compilers", "Compilers & emulators"),
            ("theme-ai", "AI & machine learning"),
            ("theme-markets", "Markets & money"),
        ]
        html = self.response.get_data(as_text=True)
        headings = re.findall(r'<h3 id="([^"]+)-heading">([^<]+)</h3>', html)
        self.assertEqual(
            [(identifier, unescape(title)) for identifier, title in headings], expected
        )
        self.assertEqual(
            re.findall(r'<p class="theme-num" aria-hidden="true">([^<]+)</p>', html),
            [f"{number:02}/05" for number in range(1, 6)],
        )
        navigation = re.search(r'<nav class="theme-nav".*?</nav>', html, re.S)
        assert navigation is not None
        self.assertEqual(
            re.findall(
                r'href="#([^"]+)"><span class="theme-num">(\d{2})</span>',
                navigation.group(),
            ),
            [
                (identifier, f"{number:02}")
                for number, (identifier, _) in enumerate(expected, 1)
            ],
        )

    def test_my_sites_cards_match_structured_data(self) -> None:
        html = self.response.get_data(as_text=True)
        match = re.search(r'id="sites".*?</section>', html, re.S)
        assert match is not None
        actual = re.findall(r'class="site-card-link" href="([^"]+)"', match.group())
        script = re.search(
            r'<script type="application/ld\+json">(.*?)</script>', html, re.S
        )
        assert script is not None
        graph = json.loads(script.group(1))["@graph"]
        site_list = next(item for item in graph if item["@type"] == "ItemList")
        person = next(item for item in graph if item["@type"] == "Person")
        sites = [element["item"] for element in site_list["itemListElement"]]
        self.assertEqual(actual, [site["url"] for site in sites])
        for site in sites:
            with self.subTest(site=site["name"]):
                self.assertEqual(site["@id"], site["url"] + "#website")
                self.assertEqual(site["author"], {"@id": person["@id"]})
        self.assertNotIn("https://zacwalk.com/", actual)

    def test_normal_and_error_pages_share_the_portrait_favicon(self) -> None:
        icon_urls = set()
        expected_ico = (Path(app.static_folder or "static") / "favicon.ico").read_bytes()
        for path, status in (("/", 200), ("/blog", 200), ("/missing", 404)):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, status)
                html = response.get_data(as_text=True)
                icons = re.findall(
                    r'<link rel="icon" href="([^"]+)" type="image/svg\+xml"',
                    html,
                )
                self.assertEqual(len(icons), 1)
                icon_urls.add(icons[0])
                url = urlsplit(icons[0])
                self.assertEqual(url.path, "/static/zacwalk-portrait.svg")
                self.assertRegex(url.query, r"^v=[\w-]+$")
                self.assertIn('<link rel="icon" href="/favicon.ico" sizes="48x48"', html)
                self.assertIn(
                    '<link rel="icon" href="/static/favicon-96.png" type="image/png" sizes="96x96"',
                    html,
                )
                self.assertIn(
                    '<link rel="apple-touch-icon" href="/static/apple-touch-icon.png" sizes="180x180"',
                    html,
                )
                with self.client.get(icons[0]) as icon:
                    self.assertEqual(icon.status_code, 200)
                    self.assertEqual(icon.mimetype, "image/svg+xml")
                    root = ElementTree.fromstring(icon.get_data())
                    _, _, width, height = map(float, root.attrib["viewBox"].split())
                    self.assertGreater(width, 0)
                    self.assertEqual(width, height)
                    self.assertEqual(
                        root.findtext("{http://www.w3.org/2000/svg}title"),
                        "ZacWalk portrait icon",
                    )
                with self.client.get("/favicon.ico") as fallback:
                    self.assertEqual(fallback.status_code, 200)
                    self.assertEqual(fallback.mimetype, "image/x-icon")
                    self.assertEqual(fallback.get_data(), expected_ico)
                with self.client.get("/static/favicon-96.png") as png96:
                    self.assertEqual(png96.status_code, 200)
                    self.assertEqual(png96.mimetype, "image/png")
                with self.client.get("/static/apple-touch-icon.png") as apple:
                    self.assertEqual(apple.status_code, 200)
                    self.assertEqual(apple.mimetype, "image/png")
        self.assertEqual(len(icon_urls), 1)

    def test_zacwalk_branding_and_canonical_metadata(self) -> None:
        response = self.client.get("/", base_url="https://zacwalk.com")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn(
            '<a class="topbar-home" href="#top">ZacWalk'
            '<span class="visually-hidden"> — Zac Walker</span></a>',
            html,
        )
        self.assertIn(
            '<h1 class="about-lede">I&rsquo;m Zac Walker, a father of three,'
            " software maker and pragmatist.</h1>",
            html,
        )
        self.assertIn(
            "<title>Zac Walker — Software Projects &amp; Open Source | ZacWalk</title>",
            html,
        )
        desc = re.search(r'<meta name="description"\s+content="([^"]+)"', html)
        assert desc is not None
        self.assertLessEqual(len(desc.group(1)), 155)
        self.assertIn('rel="canonical" href="https://zacwalk.com/"', html)
        self.assertIn('property="og:site_name" content="ZacWalk"', html)
        self.assertIn(
            'property="og:image" content="https://zacwalk.com/static/images/zac-og.jpg"',
            html,
        )
        self.assertIn('property="og:image:type" content="image/jpeg"', html)
        self.assertIn(
            'name="twitter:image" content="https://zacwalk.com/static/images/zac-og.jpg"',
            html,
        )
        # ZacWalk's header and hero stay branded ZacWalk while My Sites lists Rethinkify.
        self.assertNotIn("Rethinkify", html[html.index("<body") : html.index('id="sites"')])
        match = re.search(
            r'<script type="application/ld\+json">\s*(.*?)\s*</script>', html, re.S
        )
        assert match is not None
        graph = json.loads(match.group(1))["@graph"]
        website = next(item for item in graph if item["@type"] == "WebSite")
        self.assertEqual(website["name"], "ZacWalk")
        self.assertEqual(website["url"], "https://zacwalk.com/")
        # The other sites credit their maker by this @id; change them with it.
        person = next(item for item in graph if item["@type"] == "Person")
        self.assertEqual(person["@id"], "https://zacwalk.com/#zac")
        sites = next(item for item in graph if item["@type"] == "ItemList")
        self.assertIn(
            {
                "@type": "ListItem",
                "position": 2,
                "item": {
                    "@type": "WebSite",
                    "@id": "https://64ready.com/#website",
                    "name": "64Ready",
                    "url": "https://64ready.com/",
                    "author": {"@id": "https://zacwalk.com/#zac"},
                },
            },
            sites["itemListElement"],
        )
        robots = self.client.get("/robots.txt", base_url="https://zacwalk.com")
        self.assertIn(
            "Sitemap: https://zacwalk.com/sitemap.xml", robots.get_data(as_text=True)
        )
        sitemap_text = self.client.get(
            "/sitemap.xml", base_url="https://zacwalk.com"
        ).get_data(as_text=True)
        self.assertIn("<loc>https://zacwalk.com/</loc>", sitemap_text)
        self.assertIn("<lastmod>", sitemap_text)
        self.assertNotIn("<changefreq>", sitemap_text)
        self.assertNotIn("<priority>", sitemap_text)

    def test_old_and_www_hosts_redirect_to_zacwalk_without_losing_the_query(
        self,
    ) -> None:
        for origin in (
            "https://rethinkify.com",
            "https://www.rethinkify.com",
            "https://www.zacwalk.com",
        ):
            with self.subTest(origin=origin):
                response = self.client.get("/about?ref=old%20link", base_url=origin)
                self.assertEqual(response.status_code, 301)
                self.assertEqual(
                    response.headers["Location"],
                    "https://zacwalk.com/about?ref=old%20link",
                )
                self.assertEqual(
                    self.client.get("/health", base_url=origin).status_code, 200
                )

    def test_project_links_use_verified_public_repositories(self) -> None:
        repositories = {
            urlsplit(link).path.split("/")[2]
            for link in self.page.links
            if link.startswith("https://github.com/ZacWalk/")
        }
        self.assertEqual(
            repositories,
            {
                "dd",
                "ddc",
                "diffractor",
                "dos4z",
                "electron-bench",
                "ergo-active",
                "fast-draw",
                "http-sys-rust",
                "imagewalker",
                "lib64",
                "libdesktop",
                "libdos",
                "libfiles",
                "libmug",
                "low-ban",
                "nncpu",
                "potato",
                "stuntcarracer",
                "sys-mate",
                "vector-experiments",
                "zpilot",
            },
        )
        html = self.response.get_data(as_text=True)
        self.assertNotIn("ArtMate", html)
        self.assertNotIn("lib8bit", html)
        self.assertNotIn("trade-rl", html)
        self.assertIn("two million times", html)
        self.assertIn("20th anniversary", html)

    def test_images_exist_and_have_dimensions_and_alt_text(self) -> None:
        for image in self.page.images:
            with self.subTest(src=image.get("src")):
                source = image.get("src")
                self.assertIsNotNone(source)
                self.assertTrue(image.get("alt"))
                self.assertGreater(int(image.get("width") or "0"), 0)
                self.assertGreater(int(image.get("height") or "0"), 0)
                response = self.client.get(source or "")
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.mimetype.startswith("image/"))
                response.close()

    def test_site_logos_are_svg_with_matching_aspect_ratios(self) -> None:
        sources = {
            "/static/images/alpha-galactica-logo.svg",
            "/static/images/64ready-logo.svg",
            "/static/images/imagewalker-logo.svg",
        }
        logos = [
            image
            for image in self.page.images
            if urlsplit(image.get("src") or "").path in sources
        ]
        self.assertEqual(len(logos), len(sources))
        for image in logos:
            with self.subTest(src=image["src"]):
                response = self.client.get(image["src"] or "")
                self.assertEqual(response.mimetype, "image/svg+xml")
                root = ElementTree.fromstring(response.get_data())
                _, _, width, height = map(float, root.attrib["viewBox"].split())
                self.assertAlmostEqual(
                    int(image["width"] or "0") / int(image["height"] or "1"),
                    width / height,
                )
                response.close()

    def test_internal_anchors_resolve(self) -> None:
        for link in self.page.links:
            if link.startswith("#"):
                with self.subTest(href=link):
                    self.assertIn(link[1:], self.page.ids)

    def test_existing_routes(self) -> None:
        with self.subTest(route="/about"):
            response = self.client.get("/about")
            self.assertEqual(response.status_code, 301)
            self.assertEqual(response.headers["Location"], "/#about")
        with self.subTest(route="/blog/"):
            response = self.client.get("/blog/")
            self.assertEqual(response.status_code, 301)
            self.assertEqual(response.headers["Location"], "/blog")
        with self.subTest(route="/static/game/boot.js"):
            self.assertEqual(self.client.get("/static/game/boot.js").status_code, 404)
        for route, status, mimetype in (
            ("/health", 200, "text/html"),
            ("/robots.txt", 200, "text/plain"),
            ("/sitemap.xml", 200, "application/xml"),
            ("/missing", 404, "text/html"),
        ):
            with self.subTest(route=route):
                response = self.client.get(route)
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.mimetype, mimetype)
        self.assertEqual(
            self.client.get("/health").headers.get("Cache-Control"), "no-store"
        )
        for route, expected_cc in (
            ("/", "public, max-age=300, stale-while-revalidate=86400"),
            ("/blog", "public, max-age=300, stale-while-revalidate=86400"),
            ("/robots.txt", "public, max-age=3600"),
            ("/sitemap.xml", "public, max-age=3600"),
        ):
            with self.subTest(cache_route=route):
                response = self.client.get(route)
                self.assertEqual(response.headers.get("Cache-Control"), expected_cc)
                etag = response.headers.get("ETag")
                self.assertIsNotNone(etag)
                self.assertEqual(
                    self.client.get(
                        route, headers={"If-None-Match": etag}
                    ).status_code,
                    304,
                )


class BlogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = app.test_client()
        cls.response = cls.client.get("/blog")
        cls.html = cls.response.get_data(as_text=True)
        cls.page = PageParser()
        cls.page.feed(cls.html)
        cls.posts = json.loads(
            (Path(app.root_path) / "blog.json").read_text(encoding="utf-8")
        )
        script = re.search(
            r'<script type="application/ld\+json">(.*?)</script>', cls.html, re.S
        )
        assert script is not None
        cls.graph = json.loads(script.group(1))["@graph"]

    def test_single_archive_contains_full_articles_and_discoverable_feed(self) -> None:
        self.assertEqual(self.response.status_code, 200)
        self.assertEqual(len(self.posts), 12)
        self.assertEqual(self.html.count('<article class="blog-entry"'), 12)
        self.assertIn('rel="canonical" href="https://zacwalk.com/blog"', self.html)
        self.assertIn('type="application/atom+xml"', self.html)
        self.assertIn("Content-Security-Policy", self.response.headers)
        self.assertNotIn("reconstruct", self.html.lower())
        self.assertNotIn("approx", self.html.lower())
        for post in self.posts:
            with self.subTest(slug=post["slug"]):
                self.assertIn(post["slug"], self.page.ids)
                self.assertIn(post["title"], self.html)
                self.assertNotRegex(post["summary"], r"</?[A-Za-z][^>]*>")
                for paragraph in post["paragraphs"]:
                    self.assertIn(paragraph, self.html)
                for section in post.get("sections", []):
                    self.assertIn(section["heading"], self.html)
                    for paragraph in section["paragraphs"]:
                        self.assertIn(paragraph, self.html)
        for link in self.page.links:
            if link.startswith("#"):
                self.assertIn(link[1:], self.page.ids)
        home = self.client.get("/").get_data(as_text=True)
        self.assertIn('href="/blog"', home)
        self.assertIn('href="https://zacwalk.com/blog/atom.xml"', home)
        sitemap = ElementTree.fromstring(self.client.get("/sitemap.xml").get_data())
        locations = [
            item.text
            for item in sitemap.findall(
                "{http://www.sitemaps.org/schemas/sitemap/0.9}url/"
                "{http://www.sitemaps.org/schemas/sitemap/0.9}loc"
            )
        ]
        self.assertEqual(
            locations, ["https://zacwalk.com/", "https://zacwalk.com/blog"]
        )
        self.assertEqual(self.client.get("/blog/manager-bonus").status_code, 404)

    def test_article_schema_and_dates_match_the_visible_archive(self) -> None:
        articles = [item for item in self.graph if item["@type"] == "BlogPosting"]
        self.assertEqual(len(articles), len(self.posts))
        published = [item["datePublished"] for item in articles]
        self.assertEqual(published, sorted(published, reverse=True))
        dates = {
            "manager-bonus": "2026-10-13",
            "christmas-c64-emulator": "2025-12-29",
            "google-maps-timeline": "2024-09-30",
            "job-interviews": "2024-09-24",
            "managers-who-manipulate": "2024-09-05",
            "walkman": "2024-08-25",
            "hp-handheld-collection": "2024-08-25",
            "old-computers": "2023-04-20",
        }
        self.assertIn(
            'property="og:image" content="https://zacwalk.com/static/images/zac-og.jpg"',
            self.html,
        )
        self.assertIn('property="og:image:type" content="image/jpeg"', self.html)
        self.assertIn(
            'name="twitter:image" content="https://zacwalk.com/static/images/zac-og.jpg"',
            self.html,
        )
        for post in self.posts:
            with self.subTest(slug=post["slug"]):
                article = next(
                    item
                    for item in articles
                    if item["@id"] == "https://zacwalk.com/blog#" + post["slug"]
                )
                self.assertEqual(article["url"], article["@id"])
                self.assertEqual(article["headline"], post["title"])
                self.assertEqual(article["description"], post["summary"])
                self.assertEqual(article["datePublished"], post["published"])
                self.assertEqual(article["author"]["@id"], "https://zacwalk.com/#zac")
                self.assertNotIn("articleBody", article)
                date = datetime.fromisoformat(post["published"])
                if "updated" in post:
                    self.assertEqual(article["dateModified"], post["updated"])
                    self.assertLessEqual(
                        date, datetime.fromisoformat(article["dateModified"])
                    )
                else:
                    self.assertNotIn("dateModified", article)
                if post["slug"] in dates:
                    self.assertEqual(date.date().isoformat(), dates[post["slug"]])
                else:
                    self.assertEqual(date.weekday(), 6)

    def test_atom_contains_complete_escaped_html_and_stable_entry_links(self) -> None:
        response = self.client.get("/blog/atom.xml")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/atom+xml")
        root = ElementTree.fromstring(response.get_data())
        ns = {"a": "http://www.w3.org/2005/Atom"}
        entries = root.findall("a:entry", ns)
        self.assertEqual(len(entries), len(self.posts))
        self.assertEqual(root.findtext("a:author/a:name", namespaces=ns), "Zac Walker")
        self.assertEqual(
            root.find("a:link[@rel='self']", ns).attrib["href"],
            "https://zacwalk.com/blog/atom.xml",
        )
        articles = [item for item in self.graph if item["@type"] == "BlogPosting"]
        self.assertEqual(
            [entry.findtext("a:id", namespaces=ns) for entry in entries],
            [article["@id"] for article in articles],
        )
        for entry in entries:
            with self.subTest(id=entry.findtext("a:id", namespaces=ns)):
                href = entry.find("a:link[@rel='alternate']", ns).attrib["href"]
                self.assertIn(urlsplit(href).fragment, self.page.ids)
                content = entry.find("a:content", ns)
                self.assertEqual(content.attrib["type"], "html")
                self.assertEqual(len(content), 0)
                self.assertIn("<p>", content.text)
                introduction = re.match(r"\s*<p>(.*?)</p>", content.text, re.S)
                self.assertIsNotNone(introduction)
                assert introduction is not None
                self.assertEqual(
                    unescape(introduction.group(1)),
                    entry.findtext("a:summary", namespaces=ns),
                )
                body = PageParser()
                body.feed(content.text)
                for image in body.images:
                    self.assertTrue(image["src"].startswith("https://zacwalk.com/"))
                self.assertLessEqual(
                    datetime.fromisoformat(
                        entry.findtext("a:published", namespaces=ns)
                    ),
                    datetime.fromisoformat(entry.findtext("a:updated", namespaces=ns)),
                )
        self.assertIn(
            "Work & people",
            [entry.find("a:category", ns).attrib["term"] for entry in entries],
        )
        self.assertEqual(
            self.client.get(
                "/blog/atom.xml", headers={"If-None-Match": response.headers["ETag"]}
            ).status_code,
            304,
        )
        self.assertEqual(
            self.client.get("/blog/atom.xml").get_data(), response.get_data()
        )

    def test_downloaded_images_and_device_reference_links(self) -> None:
        thumbnails = [
            image
            for image in self.page.images
            if image.get("class") == "blog-thumbnail"
        ]
        self.assertEqual(len(thumbnails), 6)
        self.assertEqual(len(self.page.images), 12)
        for image in self.page.images:
            with self.subTest(src=image["src"]):
                self.assertTrue(image["alt"])
                self.assertGreater(int(image["width"]), 0)
                self.assertLessEqual(int(image["width"]), 1200)
                self.assertGreater(int(image["height"]), 0)
                self.assertRegex(
                    image["src"],
                    r"^/static/images/(blog/[a-z0-9-]+-v[12]\.webp|64ready-logo\.svg)$",
                )
                with self.client.get(urlsplit(image["src"]).path) as response:
                    self.assertEqual(response.status_code, 200)
                    self.assertIn(response.mimetype, {"image/webp", "image/svg+xml"})
        self.assertEqual(
            sum(
                image["src"] == "/static/images/64ready-logo.svg"
                for image in self.page.images
            ),
            2,
        )
        expected = {
            "Walkman",
            "HP-35",
            "HP_35s",
            "HP_200LX",
            "HP-15C",
            "Commodore_64",
            "VIC-20",
            "ZX_Spectrum",
            "ZX81",
            "Atari_2600",
        }
        self.assertTrue(
            {"https://en.wikipedia.org/wiki/" + name for name in expected}
            <= self.page.links
        )

    def test_code_round_trips_through_archive_feed_schema_and_download(self) -> None:
        source_path = Path(app.static_folder) / "code" / "sse2-bilinear-v1.cpp"
        source = source_path.read_text(encoding="utf-8")
        self.assertEqual(self.page.code_blocks, [source])
        self.assertIn("data-code-copy hidden", self.html)
        self.assertIn('data-code-wrap aria-pressed="false" hidden', self.html)
        self.assertIn('href="/static/code/sse2-bilinear-v1.cpp" download', self.html)
        with self.client.get("/static/code/sse2-bilinear-v1.cpp") as response:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_data(), source_path.read_bytes())
        ns = {"a": "http://www.w3.org/2005/Atom"}
        root = ElementTree.fromstring(self.client.get("/blog/atom.xml").get_data())
        entry = next(
            entry
            for entry in root.findall("a:entry", ns)
            if entry.findtext("a:id", namespaces=ns).endswith("#sse-image-resizing")
        )
        content = entry.findtext("a:content", namespaces=ns)
        parsed = PageParser()
        parsed.feed(content)
        self.assertEqual(parsed.code_blocks, [source])
        self.assertIn(
            "https://zacwalk.com/static/code/sse2-bilinear-v1.cpp", parsed.links
        )
        self.assertNotIn("<button", content)
        article = next(
            item
            for item in self.graph
            if item.get("@id") == "https://zacwalk.com/blog#sse-image-resizing"
        )
        self.assertEqual(article["headline"], "Fast image zooming with SSE2")
        self.assertNotIn("articleBody", article)

    def test_code_component_escapes_markup_without_changing_copied_text(self) -> None:
        source = '<script>alert("not executable");</script>\nif (left < right && count > 0) {}\n'
        with app.test_request_context():
            html = render_template(
                "_blog_code.html",
                code_id="example",
                example={
                    "filename": "example.cpp",
                    "title": "Escaping example",
                    "label": "C++",
                    "language": "cpp",
                    "source": source,
                },
            )
        self.assertNotIn("<script>", html)
        parsed = PageParser()
        parsed.feed(html)
        self.assertEqual(parsed.code_blocks, [source])

    def test_code_highlights_cpp_and_inline_sse2_without_touching_source(self) -> None:
        source = (
            '\n\nconst char* label = "movd xmm0";\n'
            "// paddw xmm7 <script>\n"
            "unsigned value = 0xff;\n"
            "__asm {\n"
            "    movd xmm0, value\n"
            "    /* a } inside a comment is not the end of assembly */\n"
            "    paddw xmm0, xmm1\n"
            "}\n\n"
        )
        with app.test_request_context():
            html = render_template(
                "_blog_code.html",
                code_id="sse2-example",
                example={
                    "filename": "example.cpp",
                    "title": "Mixed C++ and SSE2",
                    "label": "C++",
                    "language": "cpp",
                    "source": source,
                },
            )
        parsed = PageParser()
        parsed.feed(html)
        self.assertEqual(parsed.code_blocks, [source])
        self.assertIn('<span class="token-keyword">unsigned</span>', html)
        self.assertIn('<span class="token-number">0xff</span>', html)
        self.assertIn('<span class="token-function">movd</span>', html)
        self.assertIn('<span class="token-function">paddw</span>', html)
        self.assertIn('<span class="token-register">xmm1</span>', html)
        self.assertEqual(html.count('class="token-register"'), 3)
        self.assertIn('<span class="token-comment">// paddw xmm7 &lt;script&gt;', html)
        self.assertNotIn("<script>", html)


class GameTests(unittest.TestCase):
    def test_all_js_stages_have_firing_pockets_for_robots_and_turrets(self) -> None:
        import subprocess

        game_dir = Path(app.root_path) / "static" / "game"
        script = r"""
import { pathToFileURL } from 'node:url';
const dir = process.argv[2];
const stg = await import(pathToFileURL(dir + '/stage.js'));
const art = await import(pathToFileURL(dir + '/art.js'));
const failures = [];
for (let si = 0; si < 5; si++) {
  const st = stg.stage(si);
  const L = st.level;
  for (const w of st.waves) {
    const enter = w.at + art.PLAY_W;
    if (w.kind === 'turrets') {
      let placed = 0;
      for (const l of w.ledges) {
        if (placed >= w.count) break;
        if (l.side !== 'ceil') continue;
        const wx = Math.max(l.x0 + 8, Math.min(l.x1 - 8, enter + 40 + placed * 36));
        if (wx < enter + 6) continue;
        const gap = stg.horizontalShotPocket(L, wx, l.h + 5, 6, 5);
        if (gap < 48) failures.push(`stage ${si+1} turret wx=${wx} gap=${gap}`);
        placed++;
      }
    } else if (w.kind === 'robots') {
      let wx = enter + 12;
      for (let i = 0; i < w.count; i++) {
        let found = null;
        for (; wx < enter + 220; wx += 4) {
          let lo = Infinity, hi = 0, bare = true;
          for (let x = wx - 9; x <= wx + 9; x += 2) {
            const col = Math.max(0, Math.min(L.cols - 1, Math.floor(x / 2)));
            lo = Math.min(lo, L.floor[col]); hi = Math.max(hi, L.floor[col]);
            if (L.floor[col] !== L.ground[col]) bare = false;
          }
          if (bare && hi - lo <= 6) {
            const fh = L.floor[Math.floor(wx / 2)];
            if (stg.horizontalShotPocket(L, wx, art.PLAY_H - fh - 15, 5, 14) < 48) continue;
            found = wx; break;
          }
        }
        if (found === null) break;
        const fh = L.floor[Math.floor(found / 2)];
        const gap = stg.horizontalShotPocket(L, found, art.PLAY_H - fh - 15, 5, 14);
        if (gap < 48) failures.push(`stage ${si+1} robot wx=${found} gap=${gap}`);
        wx = found + 28;
      }
    }
  }
}
process.stdout.write(JSON.stringify(failures));
"""
        proc = subprocess.run(
            ["node", "--input-type=module", "-", str(game_dir)],
            input=script,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(json.loads(proc.stdout), [])

    def test_ctrl_f1_to_f5_stage_jump_wired_in_arcade_and_game(self) -> None:
        game_dir = Path(app.root_path) / "static" / "game"
        arcade_js = (game_dir / "arcade.js").read_text(encoding="utf-8")
        game_js = (game_dir / "game.js").read_text(encoding="utf-8")
        self.assertIn("e.ctrlKey", arcade_js)
        self.assertIn("/^F[1-5]$/.test(e.code)", arcade_js)
        self.assertIn("game.jumpToStage(Number(e.code.slice(1)) - 1)", arcade_js)
        self.assertIn("window.addEventListener('keydown', onKey)", arcade_js)
        self.assertIn("jumpToStage(index)", game_js)

    def test_all_bosses_and_attract_render_without_canvas_or_state_errors(self) -> None:
        import subprocess

        game_dir = Path(app.root_path) / "static" / "game"
        script = r"""
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.argv[2];
const imp = (f) => import(pathToFileURL(path.join(dir, f)).href);

function makeCtx(canvas) {
  return {
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    globalAlpha: 1,
    setTransform(...a) { if (!a.every(Number.isFinite)) throw new Error('setTransform non-finite'); },
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    fill() {},
    translate(x, y) { if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('translate non-finite'); },
    scale(x, y) { if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('scale non-finite'); },
    rect(...a) { if (!a.every(Number.isFinite)) throw new Error('rect non-finite'); },
    fillRect(...a) { if (!a.every(Number.isFinite)) throw new Error('fillRect non-finite'); },
    clearRect(...a) { if (!a.every(Number.isFinite)) throw new Error('clearRect non-finite'); },
    createImageData(w, h) {
      if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) throw new Error(`bad imageData ${w}x${h}`);
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData(img, x, y) {
      if (!img || canvas.width <= 0 || canvas.height <= 0) throw new Error('putImageData on 0-sized canvas');
    },
    drawImage(img, ...a) {
      if (!img || !(img.width > 0) || !(img.height > 0)) throw new Error(`drawImage 0-sized img ${img?.width}x${img?.height}`);
      if (!a.every(Number.isFinite)) throw new Error('drawImage non-finite');
      if (a.length === 8) {
        const [sx, sy, sw, sh] = a;
        if (sx < 0 || sy < 0 || sw <= 0 || sh <= 0 || sx + sw > img.width || sy + sh > img.height) {
          throw new Error(`drawImage src oob: ${[sx, sy, sw, sh]} on ${img.width}x${img.height}`);
        }
      }
    },
  };
}

globalThis.document = {
  createElement() {
    let w = 300, h = 150;
    return {
      get width() { return w; },
      set width(v) { if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new Error(`bad width ${v}`); w = v >>> 0; },
      get height() { return h; },
      set height(v) { if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new Error(`bad height ${v}`); h = v >>> 0; },
      getContext() { return this._ctx ??= makeCtx(this); },
    };
  },
};

const { Game } = await imp('game.js');
const { Pilot } = await imp('pilot.js');
const { Sound } = await imp('audio.js');
const { W, PH, H, WIDEST, canvasOf } = await imp('screen.js');
const art = await imp('art.js');

// canvasOf must remain safe even if passed directly to Array.prototype.map.
const mapped = art.podFrames().map(canvasOf);
if (mapped.some((c) => c.width <= 0 || c.height <= 0)) throw new Error('mapped canvasOf produced 0-sized canvas');

// Fight and render all 5 stage bosses in arcade mode (including NaN drag resistance).
const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
const pilot = new Pilot();
const game = new Game(canvas.getContext('2d'), pilot, new Sound(null), false, { demo: false, width: W, pixelScale: 2 });
const cleared = [];
for (let s = 0; s < 5; s++) {
  game.jumpToStage(s);
  game.scrollX = game.st.length;
  pilot.drag.x = NaN;
  for (let f = 0; f < 6000; f++) {
    if (game.lives === 0 && !game.player.alive && game.respawnIn === 1) game.lives = 2;
    game.update();
    if (!Number.isFinite(game.player.x) || !Number.isFinite(game.player.y)) throw new Error('player NaN');
    if (game.boss) {
      const cb = game.boss.coreBox();
      if (cb.w <= 0 || cb.h <= 0) throw new Error(`zero boss coreBox on stage ${s + 1}`);
    }
    game.render();
    if (game.state === 'clear') { cleared.push(s + 1); break; }
  }
}

// Attract mode across resizes and stage 1 boss.
const wc = document.createElement('canvas'); wc.width = WIDEST; wc.height = PH;
const ac = document.createElement('canvas'); ac.width = WIDEST; ac.height = PH;
const demo = new Game(wc.getContext('2d'), new Pilot(), new Sound(null), true, { demo: true, width: 640 });
for (let f = 0; f < 8000; f++) {
  if (f % 500 === 0) {
    const nw = [320, 640, 960][(f / 500) % 3];
    wc.width = nw; ac.width = nw;
    demo.resize(nw);
  }
  demo.update();
  demo.renderLayers(wc.getContext('2d'), ac.getContext('2d'));
}
process.stdout.write(JSON.stringify({ cleared }));
"""
        proc = subprocess.run(
            ["node", "--input-type=module", "-", str(game_dir)],
            input=script,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(json.loads(proc.stdout), {"cleared": [1, 2, 3, 4, 5]})

    def test_arcade_guards_against_accidental_quit_and_bad_input_state(self) -> None:
        game_dir = Path(app.root_path) / "static" / "game"
        arcade_js = (game_dir / "arcade.js").read_text(encoding="utf-8")
        input_js = (game_dir / "input.js").read_text(encoding="utf-8")
        self.assertIn(
            "e.code === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && lockTab()",
            arcade_js,
        )
        self.assertIn("if (document.fullscreenElement)", arcade_js)
        self.assertIn("dialog.addEventListener('cancel'", arcade_js)
        self.assertIn("window.innerWidth <= 0 || window.innerHeight <= 0", arcade_js)
        self.assertIn("canvas.focus({ preventScroll: true })", input_js)
        self.assertIn("on(window, 'keyup'", input_js)


if __name__ == "__main__":
    unittest.main()
