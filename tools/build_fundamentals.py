#!/usr/bin/env python3
"""Build the Fundamentals theory track from Markdown.

Source: content/fundamentals/<slug>.md (front matter: title, group, summary).
Output: site/tracks/fundamentals/<slug>.html and index.html (commit the output; Pages serves site/).

Run:  python3 tools/build_fundamentals.py   (needs: pip install markdown)
"""
import html
import pathlib
import re
import sys

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "content" / "fundamentals"
OUT = ROOT / "site" / "tracks" / "fundamentals"

# Page order matches the flashcard decks.
ORDER = {
    "Start": ["learning-map", "request-journey", "numbers-to-know", "mental-math", "logic-thinking", "estimation-problems", "interview-drills", "scenario-playbook", "devops-mindset"],
    "DevOps": ["kubernetes", "linux", "networking", "docker", "terraform", "aws", "cicd-git",
               "observability-sre", "security", "scripting", "devops-general", "ai"],
    "CS": ["data-structures", "algorithms", "binary", "computer-architecture", "operating-systems",
           "networking-internals"],
    "Deep": ["container-internals", "kubernetes-internals", "linux-networking", "distributed-systems",
             "databases-storage", "sre-practice", "debugging-performance", "cloud-architecture",
             "supply-chain-security", "go-for-infra"],
}
GROUP_TITLE = {"Start": "Bắt đầu ở đây", "DevOps": "DevOps & Cloud", "CS": "CS Fundamentals",
               "Deep": "Deep Dive: bên trong hệ thống"}
DASHES = ("—", "–")

HEAD = """<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title}</title>
  <link rel="stylesheet" href="../../_shared/editorial.css" />
  <link rel="stylesheet" href="fundamentals.css" />
  <script src="../../_shared/shell.js" data-hub="../../index.html" data-crumb="{crumb}" defer></script>
</head>
<body>
"""


def parse(path):
    text = path.read_text(encoding="utf-8")
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not m:
        sys.exit(f"{path.name}: missing front matter")
    meta = dict(line.split(":", 1) for line in m.group(1).splitlines() if ":" in line)
    meta = {k.strip(): v.strip() for k, v in meta.items()}
    for key in ("title", "group", "summary"):
        if key not in meta:
            sys.exit(f"{path.name}: front matter needs '{key}'")
    body = text[m.end():]
    if any(d in text for d in DASHES):
        sys.exit(f"{path.name}: contains an em or en dash")
    return meta, body


LIST_ITEM = re.compile(r"^\s{0,3}([-*]|\d+\.)\s")


def fix_lists(body):
    """Python-Markdown needs a blank line before a list that follows a paragraph line."""
    out, fence = [], False
    for line in body.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        prev = out[-1] if out else ""
        if (not fence and LIST_ITEM.match(line) and prev.strip() and not LIST_ITEM.match(prev)
                and not prev.startswith((" ", "\t", ">", "|", "#", "---")) and not prev.lstrip().startswith("```")):
            out.append("")
        out.append(line)
    return "\n".join(out)


def render(body):
    body = fix_lists(body)
    md = markdown.Markdown(extensions=["fenced_code", "tables", "toc", "sane_lists"],
                           extension_configs={"toc": {"toc_depth": "2"}})
    out = md.convert(body)
    out = re.sub(r"<table>", '<div class="fx-table"><table>', out).replace("</table>", "</table></div>")
    out = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', out)
    return out, md.toc_tokens


def page(slug, meta, body, prev, nxt):
    content, toc = render(body)
    toc_html = "".join(f'<li><a href="#{t["id"]}">{html.escape(t["name"])}</a></li>' for t in toc)
    nav = []
    if prev:
        nav.append(f'<a class="fx-nav-prev" href="{prev[0]}.html">&larr; {html.escape(prev[1])}</a>')
    if nxt:
        nav.append(f'<a class="fx-nav-next" href="{nxt[0]}.html">{html.escape(nxt[1])} &rarr;</a>')
    return (HEAD.format(title=html.escape(meta["title"]) + " | Fundamentals",
                        crumb="Fundamentals / " + html.escape(meta["title"]))
            + f"""  <div class="ed-container">
    <div class="ed-kicker"><a href="index.html">Fundamentals</a> / {GROUP_TITLE[meta['group']]}</div>
    <h1 class="ed-h1">{html.escape(meta['title'])}</h1>
    <p class="ed-lead">{html.escape(meta['summary'])}</p>
    <details class="fx-toc" open><summary>Mục lục</summary><ol>{toc_html}</ol></details>
    <article class="fx-article">
{content}
    </article>
    <nav class="fx-nav">{''.join(nav)}</nav>
  </div>
</body>
</html>
""")


def index(pages):
    groups = []
    for g, slugs in ORDER.items():
        cards = []
        for n, s in enumerate(slugs, 1):
            meta, words = pages[s]
            cards.append(f"""      <a class="fx-card" href="{s}.html">
        <span class="fx-num">{n:02d}</span>
        <span class="fx-card-body"><strong>{html.escape(meta['title'])}</strong>
        <span>{html.escape(meta['summary'])}</span>
        <em>~{max(1, round(words / 200))} phút đọc</em></span>
      </a>""")
        groups.append(f'    <h2 class="fx-group">{GROUP_TITLE[g]}</h2>\n    <div class="fx-grid">\n'
                      + "\n".join(cards) + "\n    </div>")
    return (HEAD.format(title="Fundamentals", crumb="Fundamentals")
            + """  <div class="ed-container">
    <div class="ed-kicker">Track 04</div>
    <h1 class="ed-h1">Fundamentals: hiểu tận gốc</h1>
    <p class="ed-lead">Lý thuyết nền tảng cho DevOps, SRE và Computer Science, viết cho người mới bắt đầu:
    mỗi khái niệm đều có ví dụ thật (lệnh, output, code), độ phức tạp, lỗi hay gặp và câu hỏi phỏng vấn
    kèm cách trả lời bằng tiếng Anh.</p>
""" + "\n".join(groups) + """
  </div>
</body>
</html>
""")


def main():
    pages = {}
    for g, slugs in ORDER.items():
        for s in slugs:
            meta, body = parse(SRC / f"{s}.md")
            if meta["group"] != g:
                sys.exit(f"{s}.md: group is {meta['group']}, expected {g}")
            pages[s] = (meta, body)
    extra = {p.stem for p in SRC.glob("*.md")} - set(pages)
    if extra:
        sys.exit(f"pages not in ORDER: {sorted(extra)}")
    flat = [s for slugs in ORDER.values() for s in slugs]
    OUT.mkdir(parents=True, exist_ok=True)
    stats = {}
    for i, s in enumerate(flat):
        meta, body = pages[s]
        prev = (flat[i - 1], pages[flat[i - 1]][0]["title"]) if i else None
        nxt = (flat[i + 1], pages[flat[i + 1]][0]["title"]) if i + 1 < len(flat) else None
        (OUT / f"{s}.html").write_text(page(s, meta, body, prev, nxt), encoding="utf-8")
        stats[s] = (meta, len(body.split()))
    (OUT / "index.html").write_text(index(stats), encoding="utf-8")
    print(f"Built {len(flat)} pages + index into {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
