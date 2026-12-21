#!/usr/bin/env python3
"""memtool — work with org-memory files from any agent that has a shell.

Finds the memory folder from --dir, $ORG_MEMORY_DIR, the folder this script
lives in (.memory/bin/memtool.py), or the nearest .memory/ above the cwd.

  brief [--logs N]                 start-of-session summary: core, last logs, open tasks
  add KIND TITLE [-b BODY|-b -]    new record; KIND: fact pref rule person dec task log
       [--source S] [--confidence C]   (ID, file, date and properties are filled in)
  get ID                           print one record
  search QUERY                     case-insensitive search across all records
  list FILE                        headings of one file (core|decisions|tasks|journal)
  open                             open tasks (TODO)
  done ID                          mark a task DONE and set :CLOSED:
  set ID KEY VALUE                 set a property, e.g.  set task-003 STATUS waiting
  append ID TEXT                   add a line to the end of a record's body
  obsolete ID [NEW_ID]             mark a record obsolete (optionally: replaced by NEW_ID)
  next-id PREFIX                   next free ID, e.g. dec-004
  check                            validate the memory format
  ui [--port N] [--host H] [--open]  local web page: open tasks, history, decisions
"""

from __future__ import annotations

import argparse
import datetime as dt
import html as html_lib
import os
import pathlib
import re
import sys

HEADING = re.compile(r"^(\*+)\s+(.*)$")
PROP = re.compile(r"^\s*:([A-Za-z0-9_-]+):\s*(.*?)\s*$")
ID_AT_START = re.compile(r"^([a-z]+-\d+)\b")
STATES = ("TODO", "DONE")
KNOWN_STATES = {"TODO", "DONE", "WAIT", "WAITING", "IN-PROGRESS", "NEXT", "CANCELLED", "CANCELED", "HOLD"}
KIND_FILE = {
    "fact": "core.org", "pref": "core.org", "rule": "core.org", "person": "core.org",
    "dec": "decisions.org", "task": "tasks.org", "log": "journal.org",
}
FILE_ALIASES = {"core": "core.org", "decisions": "decisions.org", "tasks": "tasks.org", "journal": "journal.org"}


# ---------- locating and parsing ----------

def find_memory_dir(explicit: str | None) -> pathlib.Path:
    cands = []
    if explicit:
        cands.append(pathlib.Path(explicit))
    if os.environ.get("ORG_MEMORY_DIR"):
        cands.append(pathlib.Path(os.environ["ORG_MEMORY_DIR"]))
    here = pathlib.Path(__file__).resolve().parent
    if here.name == "bin" and (here.parent / "core.org").exists():
        cands.append(here.parent)
    cwd = pathlib.Path.cwd().resolve()
    for d in [cwd, *cwd.parents]:
        cands.append(d / ".memory")
    for c in cands:
        c = c.expanduser()
        if c.is_dir() and any(c.glob("*.org")):
            return c.resolve()
    sys.exit("memtool: no memory folder found (looked for .memory/ with .org files). Use --dir.")


class Record:
    def __init__(self, path: pathlib.Path, start: int, lines: list[str]):
        self.path, self.start, self.lines = path, start, lines  # lines[0] is the heading
        m = HEADING.match(lines[0])
        self.level = len(m.group(1))
        rest = m.group(2)
        first = rest.split(" ", 1)[0]
        self.state = first if first in KNOWN_STATES else None
        self.title = rest.split(" ", 1)[1] if self.state and " " in rest else rest
        self.props: dict[str, str] = {}
        in_drawer = False
        for ln in lines[1:]:
            s = ln.strip()
            if s == ":PROPERTIES:":
                in_drawer = True
            elif s == ":END:":
                break
            elif in_drawer and (p := PROP.match(ln)):
                self.props[p.group(1).upper()] = p.group(2)
        m2 = ID_AT_START.match(self.title)
        self.id = self.props.get("ID") or (m2.group(1) if m2 else None)

    @property
    def end(self) -> int:
        return self.start + len(self.lines)

    def text(self) -> str:
        return "\n".join(self.lines).rstrip()


class OrgFile:
    def __init__(self, path: pathlib.Path):
        self.path = path
        self.lines = path.read_text(encoding="utf-8").splitlines()
        self.records: list[Record] = []
        starts = [i for i, ln in enumerate(self.lines) if HEADING.match(ln)]
        for k, s in enumerate(starts):
            e = starts[k + 1] if k + 1 < len(starts) else len(self.lines)
            self.records.append(Record(path, s, self.lines[s:e]))

    def save(self) -> None:
        tmp = self.path.with_suffix(".org.tmp")
        tmp.write_text("\n".join(self.lines).rstrip("\n") + "\n", encoding="utf-8")
        tmp.replace(self.path)


def all_files(mem: pathlib.Path) -> list[OrgFile]:
    return [OrgFile(p) for p in sorted(mem.glob("**/*.org"))]


def find_record(mem: pathlib.Path, rid: str) -> tuple[OrgFile, Record]:
    for f in all_files(mem):
        for r in f.records:
            if r.id == rid:
                return f, r
    sys.exit(f"memtool: record {rid} not found")


def next_id(mem: pathlib.Path, prefix: str) -> str:
    best = 0
    pat = re.compile(rf"\b{re.escape(prefix)}-(\d+)\b")
    for p in mem.glob("**/*.org"):
        for m in pat.finditer(p.read_text(encoding="utf-8")):
            best = max(best, int(m.group(1)))
    return f"{prefix}-{best + 1:03d}"


def today() -> str:
    return dt.date.today().isoformat()


def set_prop(f: OrgFile, r: Record, key: str, value: str) -> None:
    key = key.upper()
    i = r.start + 1
    if i < len(f.lines) and f.lines[i].strip() == ":PROPERTIES:":
        j = i + 1
        while j < len(f.lines) and f.lines[j].strip() != ":END:":
            p = PROP.match(f.lines[j])
            if p and p.group(1).upper() == key:
                f.lines[j] = f":{key}: {value}"
                return
            j += 1
        f.lines.insert(j, f":{key}: {value}")
    else:
        f.lines[i:i] = [":PROPERTIES:", f":{key}: {value}", ":END:"]


def body_end(f: OrgFile, r: Record) -> int:
    e = r.end
    while e - 1 > r.start and not f.lines[e - 1].strip():
        e -= 1
    return e


# ---------- commands ----------

def cmd_add(mem, a):
    kind = a.kind
    if kind not in KIND_FILE:
        sys.exit(f"memtool: unknown kind {kind}; use one of {', '.join(KIND_FILE)}")
    path = mem / KIND_FILE[kind]
    if not path.exists():
        sys.exit(f"memtool: {path} does not exist")
    rid = next_id(mem, kind)
    d = today()
    title = a.title.strip().replace("\n", " ")
    head = "* " + ("TODO " if kind == "task" else "") + rid + " " + (f"[{d}] " if kind == "log" else "") + title
    props = [":PROPERTIES:", f":ID: {rid}", f":CREATED: [{d}]"]
    if kind not in ("task", "log"):
        props += [f":SOURCE: {a.source}", f":CONFIDENCE: {a.confidence}"]
    props.append(":END:")
    body = sys.stdin.read() if a.body == "-" else (a.body or "").replace("\\n", "\n")
    body_lines = [ln.rstrip() for ln in body.strip("\n").splitlines()] if body.strip() else []
    text = path.read_text(encoding="utf-8").rstrip("\n")
    block = "\n".join([head, *props, *body_lines])
    path.write_text(text + "\n\n" + block + "\n", encoding="utf-8")
    print(rid)


def cmd_get(mem, a):
    _, r = find_record(mem, a.id)
    print(f"# {r.path.name}:{r.start + 1}")
    print(r.text())


def cmd_search(mem, a):
    q = a.query.lower()
    hits = 0
    for f in all_files(mem):
        for r in f.records:
            matched = [(r.start + k + 1, ln) for k, ln in enumerate(r.lines) if q in ln.lower()]
            if matched:
                hits += 1
                state = f"{r.state} " if r.state else ""
                print(f"{f.path.name}:{r.start + 1}: {state}{r.title}")
                for n, ln in matched[:3]:
                    if n != r.start + 1:
                        print(f"    {n}: {ln.strip()}")
    if not hits:
        print("no matches")


def cmd_list(mem, a):
    name = FILE_ALIASES.get(a.file, a.file)
    f = OrgFile(mem / name)
    for r in f.records:
        extra = f"  [{r.props['STATUS']}]" if "STATUS" in r.props else ""
        print(f"{r.start + 1}: {(r.state + ' ') if r.state else ''}{r.title}{extra}")


def open_tasks(mem):
    p = mem / "tasks.org"
    return [r for r in OrgFile(p).records if r.state == "TODO"] if p.exists() else []


def cmd_open(mem, a):
    tasks = open_tasks(mem)
    for r in tasks:
        extra = f"  [{r.props['STATUS']}]" if "STATUS" in r.props else ""
        print(f"TODO {r.title}{extra}")
    if not tasks:
        print("no open tasks")


def cmd_brief(mem, a):
    print(f"Memory: {mem}\n")
    core = mem / "core.org"
    if core.exists():
        print("== core.org ==")
        for r in OrgFile(core).records:
            if "OBSOLETE" not in r.props:
                print(r.text() + "\n")
    j = mem / "journal.org"
    if j.exists():
        logs = OrgFile(j).records[-a.logs:]
        print(f"== last {len(logs)} journal entries ==")
        for r in logs:
            print(r.text() + "\n")
    print("== open tasks ==")
    cmd_open(mem, a)


def cmd_done(mem, a):
    f, r = find_record(mem, a.id)
    line = f.lines[r.start]
    m = HEADING.match(line)
    rest = m.group(2)
    if rest.startswith("TODO "):
        rest = "DONE " + rest[5:]
    elif not rest.startswith("DONE "):
        rest = "DONE " + rest
    f.lines[r.start] = f"{m.group(1)} {rest}"
    set_prop(f, r, "CLOSED", f"[{today()}]")
    f.save()
    print(f"{a.id} DONE")


def cmd_set(mem, a):
    f, r = find_record(mem, a.id)
    set_prop(f, r, a.key, a.value)
    f.save()
    print(f"{a.id} :{a.key.upper()}: {a.value}")


def cmd_append(mem, a):
    f, r = find_record(mem, a.id)
    e = body_end(f, r)
    f.lines[e:e] = a.text.replace("\\n", "\n").splitlines()
    f.save()
    print(f"{a.id} updated")


def cmd_obsolete(mem, a):
    f, r = find_record(mem, a.id)
    set_prop(f, r, "OBSOLETE", f"[{today()}]")
    f.save()
    if a.new_id:
        f2 = OrgFile(f.path)
        r2 = next(x for x in f2.records if x.id == a.id)
        e = body_end(f2, r2)
        f2.lines.insert(e, f"- Заменено: [[id:{a.new_id}]]")
        f2.save()
    print(f"{a.id} obsolete")


def cmd_next_id(mem, a):
    print(next_id(mem, a.prefix))


def cmd_check(mem, a):
    problems: list[str] = []
    ids: dict[str, str] = {}
    for f in all_files(mem):
        rel = f.path.relative_to(mem)
        titles: dict[str, int] = {}
        for r in f.records:
            n = r.start + 1
            where = f"{rel}:{n}"
            if r.level > 1:
                problems.append(f"{where}: sub-heading (level {r.level}); records must be flat level-1 headings")
            if r.state and r.state not in STATES:
                problems.append(f"{where}: state {r.state} unsupported; use TODO/DONE + :STATUS:")
            if re.search(r"\s:[\w@#%:]+:\s*$", r.title):
                problems.append(f"{where}: tags in heading; move them to a property")
            if not ID_AT_START.match(r.title):
                problems.append(f"{where}: heading should start with its ID (e.g. 'dec-004 ...')")
            if r.title in titles:
                problems.append(f"{where}: duplicate heading title (also line {titles[r.title]})")
            titles[r.title] = n
            if "ID" not in r.props:
                problems.append(f"{where}: no :ID: property")
                continue
            rid = r.props["ID"]
            if rid in ids:
                problems.append(f"{where}: duplicate ID {rid} (also {ids[rid]})")
            ids[rid] = where
            if not ID_AT_START.match(r.title) or ID_AT_START.match(r.title).group(1) != rid:
                problems.append(f"{where}: ID {rid} does not match heading '{r.title}'")
            expected = KIND_FILE.get(rid.split("-", 1)[0])
            if expected and rel.name != expected:
                problems.append(f"{where}: {rid} usually lives in {expected}")
    for f in all_files(mem):
        for k, ln in enumerate(f.lines, 1):
            for m in re.finditer(r"\[\[id:([^\]]+)\]", ln):
                if m.group(1) not in ids:
                    problems.append(f"{f.path.relative_to(mem)}:{k}: broken link [[id:{m.group(1)}]]")
    if problems:
        print("\n".join(problems))
        print(f"\n{len(problems)} problem(s) in {mem}")
        return 1
    print(f"OK: {len(ids)} records in {len(all_files(mem))} files")
    return 0


# ---------- web UI ----------

ID_LINK = re.compile(r"\[\[id:([^\]]+)\]\]")
JOURNAL_TITLE = re.compile(r"^\[(\d{4}-\d{2}-\d{2})\]\s*(.*)$")


def record_body_lines(r: Record) -> list[str]:
    lines = r.lines[1:]
    if lines and lines[0].strip() == ":PROPERTIES:":
        end = next((i for i, ln in enumerate(lines) if ln.strip() == ":END:"), None)
        lines = lines[end + 1:] if end is not None else lines[1:]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return lines


def fmt_inline(text: str) -> str:
    out, pos = [], 0
    for m in ID_LINK.finditer(text):
        out.append(html_lib.escape(text[pos:m.start()]))
        rid = html_lib.escape(m.group(1), quote=True)
        out.append(f'<a class="ref" href="#id-{rid}">{rid}</a>')
        pos = m.end()
    out.append(html_lib.escape(text[pos:]))
    return "".join(out)


def render_body(r: Record) -> str:
    parts: list[str] = []
    bullets: list[str] = []

    def flush_bullets() -> None:
        if bullets:
            parts.append("<ul>" + "".join(f"<li>{fmt_inline(b)}</li>" for b in bullets) + "</ul>")
            bullets.clear()

    for ln in record_body_lines(r):
        s = ln.strip()
        if s.startswith(("- ", "+ ")):
            bullets.append(s[2:])
        elif not s:
            flush_bullets()
        else:
            flush_bullets()
            parts.append(f"<p>{fmt_inline(s)}</p>")
    flush_bullets()
    return f'<div class="body">{"".join(parts)}</div>' if parts else ""


def render_badge(text: str, cls: str = "") -> str:
    return f'<span class="badge {cls}">{html_lib.escape(text)}</span>'


def render_record(r: Record, *, journal: bool = False) -> str:
    rid = r.id or ""
    anchor = f' id="id-{html_lib.escape(rid, quote=True)}"' if rid else ""
    title = r.title
    date = ""
    if journal:
        m = JOURNAL_TITLE.match(title)
        if m:
            date, title = m.group(1), m.group(2)
    else:
        created = r.props.get("CREATED", "").strip("[]")
        date = created
    badges = []
    if rid:
        badges.append(render_badge(rid, "id"))
    if r.state:
        badges.append(render_badge(r.state, "done" if r.state == "DONE" else "todo"))
    status = r.props.get("STATUS")
    if status:
        badges.append(render_badge(status, "status"))
    date_html = f'<time>{html_lib.escape(date)}</time>' if date else ""
    return (
        f'<article class="card"{anchor}>'
        f'<div class="card-head"><div class="badges">{"".join(badges)}</div>{date_html}</div>'
        f'<h3>{fmt_inline(title)}</h3>{render_body(r)}</article>'
    )


def render_section(anchor: str, title: str, content: str, count: int | None = None,
                   empty: str = "Пока пусто") -> str:
    badge = f'<span class="count">{count}</span>' if count is not None else ""
    body = content if content.strip() else f'<p class="empty">{html_lib.escape(empty)}</p>'
    return f'<section id="{anchor}"><h2>{html_lib.escape(title)}{badge}</h2>{body}</section>'


def render_page(mem: pathlib.Path) -> str:
    def records(name: str) -> list[Record]:
        p = mem / name
        return OrgFile(p).records if p.exists() else []

    tasks = records("tasks.org")
    open_tasks = [r for r in tasks if r.state == "TODO"]
    done_tasks = [r for r in tasks if r.state == "DONE"]
    journal = list(reversed(records("journal.org")))
    decisions = list(reversed(records("decisions.org")))
    core = [r for r in records("core.org") if "OBSOLETE" not in r.props]
    today = dt.datetime.now().strftime("%d.%m.%Y %H:%M")

    tasks_html = "".join(render_record(r) for r in open_tasks)
    if done_tasks:
        done_html = "".join(render_record(r) for r in done_tasks)
        tasks_html += (f'<details class="closed"><summary>Выполненные задачи ({len(done_tasks)})</summary>'
                       f'{done_html}</details>')
    history_html = "".join(render_record(r, journal=True) for r in journal)
    decisions_html = "".join(render_record(r) for r in decisions)
    core_html = "".join(render_record(r) for r in core)

    sections = "".join([
        render_section("tasks", "Открытые задачи", tasks_html, len(open_tasks), "Открытых задач нет"),
        render_section("history", "История сессий", history_html, len(journal), "Записей в журнале пока нет"),
        render_section("decisions", "Решения", decisions_html, len(decisions), "Решений пока нет"),
        render_section("core", "Основное", core_html, len(core), "Записей пока нет"),
    ])
    project = html_lib.escape(mem.parent.name)
    return f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Память проекта — {project}</title>
<style>
:root{{--bg:#f4f5f7;--card:#fff;--text:#181b21;--muted:#687180;--line:#dde1e8;--accent:#2563eb;--soft:#eef2ff;--todo:#b45309;--todo-bg:#fef3c7;--done:#0f766e;--done-bg:#ccfbf1;}}
@media (prefers-color-scheme:dark){{:root{{--bg:#111318;--card:#181c23;--text:#e8ebf0;--muted:#98a2b3;--line:#2a303b;--accent:#7aa2ff;--soft:#1d2740;--todo:#fbbf24;--todo-bg:#3b2f12;--done:#5eead4;--done-bg:#12332e;}}}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}
.wrap{{max-width:960px;margin:0 auto;padding:32px 20px 64px}}
header{{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:20px}}
.eyebrow{{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}}
h1{{font-size:26px;margin:4px 0 0;line-height:1.2}}
h1 span{{color:var(--muted);font-weight:500}}
.updated{{font-size:13px;color:var(--muted);text-align:right}}
.updated a{{display:inline-block;margin-top:6px;color:var(--accent);text-decoration:none;font-weight:500}}
nav{{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:28px}}
nav a{{padding:6px 12px;border:1px solid var(--line);border-radius:999px;color:var(--text);text-decoration:none;font-size:13px;background:var(--card)}}
nav a:hover{{border-color:var(--accent);color:var(--accent)}}
section{{margin-bottom:40px;scroll-margin-top:16px}}
h2{{font-size:17px;margin:0 0 12px;display:flex;align-items:center;gap:8px}}
.count{{font-size:12px;color:var(--muted);background:var(--card);border:1px solid var(--line);border-radius:999px;padding:1px 8px}}
.card{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:10px}}
.card:target{{border-color:var(--accent);box-shadow:0 0 0 3px var(--soft)}}
.card-head{{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}}
.badges{{display:flex;gap:6px;flex-wrap:wrap}}
.badge{{font-size:11px;font-weight:600;letter-spacing:.03em;padding:2px 7px;border-radius:999px;background:var(--soft);color:var(--accent)}}
.badge.todo{{background:var(--todo-bg);color:var(--todo)}}
.badge.done{{background:var(--done-bg);color:var(--done)}}
.badge.status{{background:transparent;border:1px solid var(--line);color:var(--muted)}}
.card time{{font-size:12px;color:var(--muted);white-space:nowrap}}
.card h3{{font-size:16px;margin:0 0 6px;line-height:1.35}}
.body{{font-size:14px;color:var(--text)}}
.body p{{margin:4px 0}}
.body ul{{margin:4px 0;padding-left:20px}}
.body li{{margin:2px 0}}
.ref{{color:var(--accent);text-decoration:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}}
.ref:hover{{text-decoration:underline}}
.empty{{color:var(--muted);font-size:14px;margin:0}}
.closed{{margin-top:16px}}
.closed summary{{cursor:pointer;color:var(--muted);font-size:13px;margin-bottom:10px}}
.closed .card{{opacity:.75}}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div><div class="eyebrow">org-memory</div><h1>Память проекта <span>{project}</span></h1></div>
  <div class="updated">обновлено {today}<br><a href="">↻ Обновить</a></div>
</header>
<nav>
  <a href="#tasks">Задачи</a><a href="#history">История</a><a href="#decisions">Решения</a><a href="#core">Основное</a>
</nav>
<main>{sections}</main>
</div>
</body>
</html>
"""


def cmd_ui(mem, a):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path.split("?", 1)[0] not in ("/", "/index.html"):
                self.send_error(404)
                return
            try:
                body = render_page(mem).encode("utf-8")
            except Exception as exc:  # keep the server alive on a bad edit
                self.send_error(500, str(exc))
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, fmt, *args):
            pass

    try:
        server = ThreadingHTTPServer((a.host, a.port), Handler)
    except OSError as exc:
        sys.exit(f"memtool: cannot start UI on {a.host}:{a.port}: {exc}")
    host = "127.0.0.1" if a.host in ("0.0.0.0", "::") else a.host
    url = f"http://{host}:{server.server_address[1]}/"
    print(f"Memory UI: {url}  (Ctrl+C to stop)", flush=True)
    if a.open:
        import webbrowser
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        server.server_close()
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="memtool", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", help="memory folder (default: auto-detect)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("brief"); p.add_argument("--logs", type=int, default=3); p.set_defaults(fn=cmd_brief)
    p = sub.add_parser("add"); p.add_argument("kind"); p.add_argument("title")
    p.add_argument("-b", "--body", help="body text, or - to read stdin")
    p.add_argument("--source", default="chat", choices=["chat", "code", "doc", "inferred"])
    p.add_argument("--confidence", default="high", choices=["high", "medium", "low"])
    p.set_defaults(fn=cmd_add)
    p = sub.add_parser("get"); p.add_argument("id"); p.set_defaults(fn=cmd_get)
    p = sub.add_parser("search"); p.add_argument("query"); p.set_defaults(fn=cmd_search)
    p = sub.add_parser("list"); p.add_argument("file"); p.set_defaults(fn=cmd_list)
    p = sub.add_parser("open"); p.set_defaults(fn=cmd_open)
    p = sub.add_parser("done"); p.add_argument("id"); p.set_defaults(fn=cmd_done)
    p = sub.add_parser("set"); p.add_argument("id"); p.add_argument("key"); p.add_argument("value")
    p.set_defaults(fn=cmd_set)
    p = sub.add_parser("append"); p.add_argument("id"); p.add_argument("text"); p.set_defaults(fn=cmd_append)
    p = sub.add_parser("obsolete"); p.add_argument("id"); p.add_argument("new_id", nargs="?")
    p.set_defaults(fn=cmd_obsolete)
    p = sub.add_parser("next-id"); p.add_argument("prefix"); p.set_defaults(fn=cmd_next_id)
    p = sub.add_parser("check"); p.set_defaults(fn=cmd_check)
    p = sub.add_parser("ui", help="local web page with open tasks and history")
    p.add_argument("--host", default="127.0.0.1", help="bind address (default: 127.0.0.1)")
    p.add_argument("--port", type=int, default=8765, help="port (default: 8765)")
    p.add_argument("--open", action="store_true", help="open the page in the default browser")
    p.set_defaults(fn=cmd_ui)
    a = ap.parse_args(argv)
    mem = find_memory_dir(a.dir)
    return a.fn(mem, a) or 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
