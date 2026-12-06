from __future__ import annotations

import hashlib
import json
import os
from datetime import date
from pathlib import Path
from typing import NotRequired, TypedDict
from urllib.parse import urlsplit

from flask import (
    Flask,
    Response,
    abort,
    redirect,
    render_template,
    request,
    send_from_directory,
)
from flask.typing import ResponseReturnValue
from markupsafe import Markup, escape
from pygments import lex
from pygments.lexer import bygroups, inherit, using
from pygments.lexers import CppLexer, NasmLexer, get_lexer_by_name
from pygments.token import Comment, Keyword, Name, Number, Punctuation, String, Text

app = Flask(__name__)

_IS_PROD = os.getenv("GAE_ENV", "").startswith("standard")

# The menu and game scripts are served from this origin, so script-src stays at
# 'self' with nothing inline. JSON-LD is a data block rather than
# executable script, so the policy does not affect it.
_CSP = (
    "default-src 'none'; "
    "img-src 'self'; "
    "style-src 'self' https://fonts.googleapis.com; "
    "font-src https://fonts.gstatic.com; "
    "script-src 'self'; "
    "base-uri 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'self'"
)


@app.after_request
def _security_headers(response: Response) -> Response:
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Content-Security-Policy", _CSP)
    response.headers.setdefault(
        "Permissions-Policy",
        "geolocation=(), microphone=(), camera=(), payment=()",
    )
    if _IS_PROD:
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
    return response


# Canonical site origin used in absolute URLs (sitemap, canonical tags, OG, JSON-LD).
SITE_ORIGIN = "https://zacwalk.com"


class BlogImage(TypedDict):
    filename: str
    thumbnail: str
    alt: str
    width: int
    height: int
    caption: str


class BlogPost(TypedDict):
    slug: str
    title: str
    published: str
    topic: str
    summary: str
    original_url: str | None
    image: BlogImage | None
    paragraphs: list[str]
    sections: NotRequired[list[BlogSection]]


class BlogCode(TypedDict):
    filename: str
    title: str
    language: str
    label: str
    source: NotRequired[str]


class BlogSection(TypedDict):
    heading: str
    paragraphs: list[str]
    code: NotRequired[BlogCode]


class MsvcCppLexer(CppLexer):
    tokens = {
        "keywords": [
            (
                r"(__asm|_asm)\b(\s*)(\{)",
                bygroups(Keyword.Reserved, Text.Whitespace, Punctuation),
                "msvc-asm",
            ),
            inherit,
        ],
        "msvc-asm": [
            (r"/\*[\s\S]*?\*/", Comment.Multiline),
            (r"//[^\n]*|;[^\n]*", Comment.Single),
            (r""""(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'""", String),
            (r"\}", Punctuation, "#pop"),
            (
                r"""[^}/;"']+""",
                using(NasmLexer, stripnl=False, ensurenl=False),
            ),
            (r".", Text),
        ],
    }


_BLOG_UPDATED = "2026-12-09T15:35:16Z"
_BLOG_POSTS: list[BlogPost] = sorted(
    json.loads(Path(__file__).with_name("blog.json").read_text(encoding="utf-8")),
    key=lambda post: post["published"],
    reverse=True,
)
for _post in _BLOG_POSTS:
    for _section in _post.get("sections", []):
        if _code := _section.get("code"):
            _code["source"] = (
                Path(app.static_folder or "static") / "code" / _code["filename"]
            ).read_text(encoding="utf-8")
_CANONICAL_HOST = urlsplit(SITE_ORIGIN).hostname
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0"}


@app.before_request
def _redirect_to_canonical_host() -> ResponseReturnValue | None:
    """Redirect legacy, www and App Engine hosts to the canonical origin.

    Otherwise search engines crawl each host as a separate copy of the site. /health keeps
    answering on any host for uptime checks; /static never reaches this hook (app.yaml).
    """
    host = (request.host or "").split(":")[0].lower()
    if (
        not host
        or host == _CANONICAL_HOST
        or host in _LOCAL_HOSTS
        or request.path == "/health"
    ):
        return None
    path = request.full_path if request.query_string else request.path
    return redirect(
        SITE_ORIGIN + path, code=301 if request.method in {"GET", "HEAD"} else 308
    )


_STYLESHEET = Path(app.static_folder or "static") / "styles.css"
_GAME = Path(app.static_folder or "static") / "game"


def _asset_version() -> str:
    """Cache-busting token so a long static expiry never serves a stale stylesheet.

    Taken from the file's contents, not its modification time: App Engine stamps every
    deployed file 1980-01-01, so an mtime token would never change between deploys.
    """
    try:
        return hashlib.sha256(_STYLESHEET.read_bytes()).hexdigest()[:12]
    except OSError:
        return "0"


def _game_version() -> str:
    """Version token for the game's scripts, from all of their contents.

    The modules import each other by relative URL, so the token goes in the path rather than
    a query string (/game/<token>/boot.js). Then every import carries it, and game_script
    below can let browsers keep one deploy's set of modules for a month.
    """
    digest = hashlib.sha256()
    try:
        for path in sorted(_GAME.glob("*.js")):
            digest.update(path.name.encode())
            digest.update(path.read_bytes())
    except OSError:
        return "0"
    return digest.hexdigest()[:12]


_ASSET_VERSION = _asset_version()
_GAME_VERSION = _game_version()


@app.context_processor
def _template_globals() -> dict[str, object]:
    return {
        "site_origin": SITE_ORIGIN,
        "asset_version": _ASSET_VERSION if _IS_PROD else _asset_version(),
        "game_version": _GAME_VERSION if _IS_PROD else _game_version(),
        "current_year": date.today().year,
    }


@app.get("/")
def index() -> str:
    return render_template(
        "index.html",
        canonical_url=f"{SITE_ORIGIN}/",
    )


@app.template_filter("blog_date")
def blog_date(value: str) -> str:
    return date.fromisoformat(value[:10]).strftime("%d %B %Y").lstrip("0")


@app.template_filter("blog_text")
def blog_text(post: BlogPost) -> str:
    parts = [post["summary"]]
    parts.extend(str(Markup(paragraph).striptags()) for paragraph in post["paragraphs"])
    for section in post.get("sections", []):
        parts.append(section["heading"])
        parts.extend(
            str(Markup(paragraph).striptags()) for paragraph in section["paragraphs"]
        )
        if code := section.get("code"):
            assert "source" in code
            parts.append(code["source"])
    return "\n\n".join(parts)


@app.template_filter("blog_highlight")
def blog_highlight(code: BlogCode) -> Markup:
    assert "source" in code
    lexer = (
        MsvcCppLexer(stripnl=False, ensurenl=False)
        if code["language"] == "cpp"
        else get_lexer_by_name(code["language"], stripnl=False, ensurenl=False)
    )
    token_classes = (
        (Comment.PreprocFile, "token-string"),
        (Comment.Preproc, "token-keyword"),
        (Comment, "token-comment"),
        (Keyword, "token-keyword"),
        (String, "token-string"),
        (Number, "token-number"),
        (Name.Function, "token-function"),
        (Name.Builtin, "token-register"),
    )
    parts: list[Markup] = []
    for token, text in lex(code["source"], lexer):
        css_class = next(
            (name for parent, name in token_classes if token in parent), None
        )
        parts.append(
            Markup('<span class="{}">{}</span>').format(css_class, text)
            if css_class
            else escape(text)
        )
    return Markup("").join(parts)


@app.get("/blog")
def blog() -> str:
    return render_template(
        "blog.html",
        canonical_url=f"{SITE_ORIGIN}/blog",
        posts=_BLOG_POSTS,
        blog_updated=_BLOG_UPDATED,
    )


@app.get("/blog/atom.xml")
def blog_atom() -> Response:
    entries = [
        (
            post,
            render_template(
                "_blog_content.html",
                post=post,
                content_origin=SITE_ORIGIN,
                feed=True,
            ),
        )
        for post in _BLOG_POSTS
    ]
    xml = render_template("blog_atom.xml", entries=entries, blog_updated=_BLOG_UPDATED)
    response = Response(xml, mimetype="application/atom+xml")
    response.set_etag(hashlib.sha256(xml.encode("utf-8")).hexdigest())
    return response.make_conditional(request)


@app.get("/favicon.ico")
def favicon() -> Response:
    return send_from_directory(
        app.static_folder or "static", "zacwalk-portrait.svg", mimetype="image/svg+xml"
    )


@app.get("/game/<version>/<name>")
def game_script(version: str, name: str) -> Response:
    """The game's modules, under the version token of the deploy they belong to.

    Only the current token is served, so modules from two deploys can never meet in one
    page: a tab opened before a deploy gets a 404 for its old token until it reloads. The files
    under a token never change, so production lets browsers keep them for a month. The MIME
    type is set here because module scripts need a JavaScript one, and Windows can map .js to
    text/plain.
    """
    current = _GAME_VERSION if _IS_PROD else _game_version()
    if version != current or not name.endswith(".js"):
        abort(404)
    response = send_from_directory(_GAME, name, mimetype="text/javascript")
    response.headers["Cache-Control"] = (
        "public, max-age=2592000, immutable" if _IS_PROD else "no-cache"
    )
    return response


@app.errorhandler(404)
def not_found(_error: Exception) -> tuple[str, int]:
    return (
        render_template(
            "error.html",
            code="404",
            title="Page not found",
            message="That page has been refactored out of existence.",
        ),
        404,
    )


@app.errorhandler(500)
def server_error(_error: Exception) -> tuple[str, int]:
    return (
        render_template(
            "error.html",
            code="500",
            title="Something broke",
            message="Works on my machine. Try again in a moment.",
        ),
        500,
    )


@app.get("/health")
def health() -> tuple[str, int]:
    return "ok", 200


@app.get("/about")
def about() -> ResponseReturnValue:
    """The CV used to be its own page; it is now the home page's #about section."""
    return redirect("/#about", code=301)


@app.get("/robots.txt")
def robots_txt() -> Response:
    body = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /health\n"
        f"Sitemap: {SITE_ORIGIN}/sitemap.xml\n"
    )
    return Response(body, mimetype="text/plain")


@app.get("/sitemap.xml")
def sitemap_xml() -> Response:
    # No <lastmod>: nothing records when the page last changed (App Engine stamps deployed
    # files 1980-01-01), and search engines ignore a lastmod that is always today.
    pages = [
        {
            "loc": f"{SITE_ORIGIN}/",
            "changefreq": "weekly",
            "priority": "1.0",
        },
        {
            "loc": f"{SITE_ORIGIN}/blog",
            "changefreq": "monthly",
            "priority": "0.8",
        },
    ]
    xml = render_template("sitemap.xml", pages=pages)
    return Response(xml, mimetype="application/xml")


if __name__ == "__main__":
    # Local dev only; production uses gunicorn via app.yaml entrypoint.
    app.run(port=8081, host="localhost", debug=True)
