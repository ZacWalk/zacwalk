# About zacwalk.com

Personal site of Zac Walker — a home page covering his sites, open-source projects,
professional work and education, with a separate single-page blog archive.
The home page opens on an 80s title screen, the attract mode of an
R-Type-style shooter drawn in C64 pixels: the real game plays itself in grey behind the portrait,
and scrolling takes you back in time to a Commodore 64 `READY.` prompt. Press start on the title
screen and it is your game.

Canonical site: [zacwalk.com](https://zacwalk.com).

![The zacwalk.com title screen](../screenshot.png)

The Google Cloud project is **ZacWalk**, ID `zacwalk`. The local folder is
`zacwalk`; the upstream is [ZacWalk/zacwalk](https://github.com/ZacWalk/zacwalk).
Any non-canonical host (such as `www.zacwalk.com` or legacy domain mappings)
permanently redirects to the same path and query on `zacwalk.com`. The
`rethinkify` Google Cloud project now hosts the Rethinkify app site
(`rethinkify-site`).

## Stack

A small Flask app on Google App Engine (Python 3.13 standard environment), served by
gunicorn. Server-rendered Jinja2 and hand-written CSS. The compact menu and the title screen's
game use plain JavaScript with no build step; the
`Content-Security-Policy` in `web/main.py` allows scripts from this origin only.

## Layout

```
web/
├── app.yaml           # App Engine config: runtime, scaling, static handlers
├── main.py            # Routes, security headers, asset versioning
├── blog.json          # Blog articles, dates, source links and image metadata
├── requirements.txt
├── static/
│   ├── zacwalk-portrait.svg
│   ├── game/          # The game: boot.js, the attract mode and its pilot, the cabinet, the game,
│   │                  # its art, stages and sound chip
│   ├── images/
│   └── styles.css
└── templates/
    ├── index.html     # The page
    ├── blog.html      # Single archive, native article disclosures and JSON-LD
    ├── _blog_content.html # Shared article body for the archive and Atom
    ├── blog_atom.xml  # Full-content Atom feed
    ├── error.html     # 404 / 500, as C64 error screens
    └── sitemap.xml
```

## Project layout

Projects are told as five short stories, one per interest (photos, desktop apps, compilers,
AI and markets), in the spirit of [bellard.org](https://bellard.org/): plain first-person paragraphs
with the achievements linked inline, whether they are my repos or work in other projects such
as GCC and Electron. Each story has one picture, which sits beside it and keeps pace as you
read; on phones it sits above.

Descriptions follow the linked public GitHub READMEs. Only public repositories are linked.
The Alpha Galactica, 64Ready and ImageWalker cards use local copies of their original SVG logos;
project pictures come from the public repos' screenshots. Use a new filename when replacing
an image, because App Engine caches pictures for 30 days.

## The game

A sideways-scrolling shoot-'em-up in the spirit of R-Type, with procedural terrain, enemies,
bosses and sound plus hi-res orthographic pixel art (`hardware.js`) for its 1980s CPUs,
computers and peripherals. Its five stages progress through classic 1980s CPUs — 6502, Z80,
8088, 68000 and 80286 — each opening with the CPU specimen and a short historical blurb that
scrolls away in the backdrop, featuring its iconic home computers multiple times alongside
period peripherals (Apple II and Commodore 64; ZX Spectrum and Amstrad CPC 464; IBM PC 5150
and Tandy 1000; Amiga 500 and Apple Macintosh; IBM PC AT and a 286 clone, plus floppy drives,
datasette, joystick, dot-matrix printer, modem and disk box/mouse), and ending in a
centipede-walking real-chip boss (`MCS6502`, `Z80A CPU`, `I8088`, `MC68000P8` and `80286-10`)
framed by dim assembly instructions in the backdrop. Chrome endoskeletons in the style of
Terminator 2 march along the floor. Its soundtrack, a tune for each stage and a boss theme, was
written for it and its C64 version with turbo-sid; an AudioWorklet plays it on an emulated 6502
and SID. Bosses fire ordinary round bullets; their firing patterns and the final boss's
enemy-spawning attack remain.

Arrow keys or WASD fly, holding space fires and charges the beam, letting go fires it. P pauses,
M mutes, F goes full screen and Escape quits. A gamepad works, and on a touch screen you drag to
fly and let go to fire the beam.

Until someone presses start, the game plays itself behind the portrait, in grey so it never
competes with the face, with only its shots and explosions in colour. Its screen widens to fill
the window, up to three times the arcade's, so the game plays out on both sides of the portrait.
The stages are the same every time, but the pilot is not: it looks a short way ahead along every
way it could steer, dodges what it sees coming, and takes on a different style each game, so no
two demos play out alike. **Pause demo** freezes the background; **Press start**
still opens the game. Reduced motion shows a still frame, and scrolling away
stops the demo.

Scores remain browser-local under the compatible `rethinkify-scores` key.
Browser storage is origin-specific, so old-domain scores do not automatically
transfer to `zacwalk.com`.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | The page |
| `/blog` | Single blog archive, with expandable articles and fragment permalinks |
| `/blog/atom.xml` | Full-content Atom feed, with conditional ETag requests |
| `/about` | 301 to `/#about`, the CV section |
| `/health` | `ok` (200) for uptime checks |
| `/robots.txt` | Generated, points at the sitemap |
| `/sitemap.xml` | Generated |
| `/favicon.ico` | Serves `static/zacwalk-portrait.svg` |
| `/game/<version>/<file>.js` | The game's modules, only under the current version token |

## Blog

Edit articles in `web/blog.json`; entries are shown newest first. Slugs are permanent:
both shared links and Atom entry IDs use `https://zacwalk.com/blog#<slug>`. There are
no individual article pages. All text is server-rendered, and native `details` elements
work without JavaScript. `static/blog-v2.js` opens linked entries, adds expand/collapse-all
controls and enhances code blocks. Give that script a new versioned filename if it changes
after deployment.

The archive has canonical and social metadata, a `Blog`/`BlogPosting` JSON-LD graph,
breadcrumbs, a sitemap entry and feed discovery on both the archive and home page.
Fragment links identify articles within this one document; they do not create independently
indexed pages or per-article social previews.

The seven LinkedIn dates come from their public `SocialMediaPosting.datePublished`
metadata, rather than the years in the supplied notes. Links retain the original posts.
The C64 entry keeps the author's 29 December 2025 date. Other unknown article dates use
Sunday dates chosen for the archive, displayed without qualifiers. The GCC note follows the verified
7 May 2024 merge; the 2011 Diffractor year follows the
[public release history](https://handwiki.org/wiki/Software:Diffractor_(software)).
The anniversary note concerns twenty years since ImageWalker 2.3 (2006), not its first
release (1998).

`summary` is a plain-text introduction: keep links and formatting in `paragraphs`, which
contains trusted, reviewed HTML fragments, not user input. The introduction appears once
above the article on the page and leads its full Atom content and structured article text.
Do not repeat it as the first body paragraph. The same article
body, pictures and original-post links are included as escaped HTML in the Atom feed. Set
`_BLOG_UPDATED` in `web/main.py` to the actual UTC revision time when editing the archive;
it is deliberately stable between requests, unlike a file mtime or today's date.

Longer articles can add `sections`: each has a `heading`, `paragraphs`, and an optional
`code` object with `filename`, `title`, `language` and `label`. Code is loaded from
`web/static/code/` as plain text, never trusted HTML. `_blog_code.html` renders the shared
component: a labelled, keyboard-scrollable code pane, source download, optional line wrapping
and a copy button with success/failure feedback. Without JavaScript the source and download
remain usable. Pygments highlights source on the server, using the token colours and span
approach of 64Ready's editor. The C++ lexer delegates MSVC `__asm { ... }` blocks to its x86
assembly lexer so instructions and registers are coloured too; other language names use
Pygments' built-in lexers. Highlight spans preserve the exact plain-text source for copying.
Atom includes escaped code and absolute download links, without interactive
controls; structured article text also includes the complete source and section headings.
Use a new versioned source filename when changing an example after publication.

The SSE2 display-scaling example uses C++98-era syntax, raw pointers and explicitly
allocated tables. It requires the **x86** MSVC compiler; x64 MSVC has no inline assembler.
From an x86 Native Tools command prompt, compile and run its scalar-reference checks:

```powershell
cl /nologo /EHsc /O2 /W4 /WX /arch:IA32 test\sse2_resize_test.cpp /Fo"$env:TEMP\sse2_resize_test.obj" /Fe"$env:TEMP\sse2_resize_test.exe"
& "$env:TEMP\sse2_resize_test.exe"
```

The harness includes the exact downloadable file, checks every weight from 0 to 256 against
scalar channel arithmetic, and exercises 1,225 resizes with padded rows, single-pixel axes,
enlargements and reductions. This verifies pixels and error reporting, not a speed claim.

The five supplied pictures are WebP, at most 1200px wide, in `static/images/blog/`,
with descriptive, versioned filenames and explicit dimensions. Their original downloads
are untouched. Each has a separate 240x160 thumbnail, shown in its collapsed summary;
opening the article replaces the thumbnail with the full picture. Device names link to
Wikipedia. Preserve source text when adding links.
Image filenames are relative to `static/images/`; the C64 article reuses the 64Ready SVG
logo as both its full illustration and collapsed thumbnail.

## Developing

Run these commands from the repository root.

```powershell
.\dd.ps1 run              # http://localhost:8081
.\dd.ps1 format           # Black, on web/
.\dd.ps1 format --check   # Black, no writes
```

`run` uses `.venv` if present; otherwise create one and
`pip install -r web/requirements.txt`.

Check the page's project links, images, anchors and routes without network access:

```powershell
.\.venv\Scripts\python -m unittest discover -s test
```

The project-link test records the public repository names verified for the page. Check
GitHub visibility and the README before adding a name or changing a description.

The favicon is the vector portrait in `web/static/zacwalk-portrait.svg`. The other
sites use the same SVG on their ZacWalk card; run `..\tools\sync_site_cards.ps1`
from this folder after changing it. Bump the portrait URL's `v` in the home and
error pages and in the shared card template when replacing the artwork.

## Deploying

```powershell
.\dd.ps1 deploy
```

Ships to the `zacwalk` App Engine project in `europe-west1`. The target project is
hard-pinned in `dd.ps1` so a misconfigured `gcloud config` cannot deploy elsewhere.
