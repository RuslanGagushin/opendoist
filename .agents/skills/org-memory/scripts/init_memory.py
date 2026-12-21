#!/usr/bin/env python3
"""Create org-mode agent memory in a project and connect it to coding agents.

Usage:
    python3 init_memory.py [PROJECT_DIR] [--agents auto|all|LIST]
                           [--gitignore] [--dry-run]

LIST is comma-separated: claude, codex, cursor, gemini, opencode, copilot.
auto (default) = claude + copilot plus any agent whose project folder/config
exists or whose CLI is on PATH.

The memory instructions live in AGENTS.md. CLAUDE.md and GEMINI.md only import
it with "@AGENTS.md"; Codex, Cursor, OpenCode and Copilot read AGENTS.md natively.
Idempotent: memory files are never overwritten; instruction blocks are
replaced between markers.
"""

from __future__ import annotations

import argparse
import datetime as dt
import pathlib
import shutil
import sys

SKILL_DIR = pathlib.Path(__file__).resolve().parent.parent
TEMPLATES = SKILL_DIR / "templates"
MEMORY_FILES = ["core.org", "decisions.org", "tasks.org", "journal.org"]
BIN_FILES = ["memtool.py"]
BEGIN, END = "<!-- org-memory:begin -->", "<!-- org-memory:end -->"
AGENTS = ["claude", "codex", "cursor", "gemini", "opencode", "copilot"]

# Extra instruction files for agents that don't read AGENTS.md natively.
# They only import AGENTS.md, where the memory instructions live.
INSTRUCTIONS = {
    "claude": "CLAUDE.md",
    "gemini": "GEMINI.md",
}
REFERENCE = "@AGENTS.md"


class Plan:
    def __init__(self, dry: bool):
        self.dry, self.log = dry, []

    def note(self, msg: str) -> None:
        self.log.append(msg)

    def write(self, path: pathlib.Path, text: str, what: str, mode: int | None = None) -> None:
        self.note(f"{'[dry-run] ' if self.dry else ''}{what}: {path}")
        if not self.dry:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            if mode:
                path.chmod(mode)


# ---------- memory files ----------

def create_memory(root: pathlib.Path, plan: Plan) -> pathlib.Path:
    mem = root / ".memory"
    ctx = {"DATE": dt.date.today().isoformat(), "PROJECT": root.name, "PROJECT_DIR": str(root)}
    for name in MEMORY_FILES:
        target = mem / name
        if target.exists():
            plan.note(f"exists, kept: {target}")
            continue
        text = (TEMPLATES / name).read_text(encoding="utf-8")
        for k, v in ctx.items():
            text = text.replace("{{" + k + "}}", v)
        plan.write(target, text, "created")
    # Tools are copied into the project so every agent finds them at the same path.
    for name in BIN_FILES:
        src, dst = SKILL_DIR / "scripts" / name, mem / "bin" / name
        new = src.read_text(encoding="utf-8")
        if dst.exists() and dst.read_text(encoding="utf-8") == new:
            plan.note(f"up to date: {dst}")
        else:
            plan.write(dst, new, "updated" if dst.exists() else "installed", 0o755)
    return mem


def update_block(path: pathlib.Path, body: str, plan: Plan) -> None:
    block = f"{BEGIN}\n{body.strip()}\n{END}\n"
    old = path.read_text(encoding="utf-8") if path.exists() else ""
    if BEGIN in old and END in old:
        head, rest = old.split(BEGIN, 1)
        tail = rest.split(END, 1)[1]
        new = head + block.rstrip("\n") + tail
    else:
        new = (old.rstrip("\n") + "\n\n" + block) if old.strip() else block
    if new == old:
        plan.note(f"up to date: {path}")
    else:
        plan.write(path, new, "memory block in" if old else "created")


# ---------- agent detection ----------

def detect(root: pathlib.Path) -> list[str]:
    found = ["claude", "copilot"]
    probes = {
        "codex": [root / ".codex", "codex"],
        "cursor": [root / ".cursor", root / ".cursorrules", "cursor", "cursor-agent"],
        "gemini": [root / ".gemini", root / "GEMINI.md", "gemini"],
        "opencode": [root / "opencode.json", root / "opencode.jsonc", root / ".opencode", "opencode"],
    }
    for agent, marks in probes.items():
        if any((m.exists() if isinstance(m, pathlib.Path) else shutil.which(m)) for m in marks):
            found.append(agent)
    return found


def parse_agents(value: str, root: pathlib.Path) -> list[str]:
    if value == "auto":
        return detect(root)
    if value == "all":
        return list(AGENTS)
    chosen = [a.strip().lower() for a in value.split(",") if a.strip()]
    bad = [a for a in chosen if a not in AGENTS]
    if bad:
        sys.exit(f"Error: unknown agent(s) {bad}; choose from {AGENTS}")
    return chosen


def update_gitignore(root: pathlib.Path, plan: Plan) -> None:
    path = root / ".gitignore"
    old = path.read_text(encoding="utf-8") if path.exists() else ""
    if any(ln.strip() in (".memory", ".memory/") for ln in old.splitlines()):
        plan.note(f"up to date: {path}")
        return
    sep = "" if not old or old.endswith("\n") else "\n"
    plan.write(path, old + sep + ".memory/\n", "added .memory/ to")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("project", nargs="?", default=".", help="project root (default: current dir)")
    ap.add_argument("--agents", default="auto", help="auto (default), all, or e.g. claude,codex,cursor")
    ap.add_argument("--gitignore", action="store_true", help="add .memory/ to .gitignore")
    ap.add_argument("--dry-run", action="store_true", help="show what would change")
    a = ap.parse_args()

    root = pathlib.Path(a.project).expanduser().resolve()
    if not root.is_dir():
        sys.exit(f"Error: {root} is not a directory")
    agents = parse_agents(a.agents, root)
    plan = Plan(a.dry_run)
    plan.note("agents: " + ", ".join(agents))

    create_memory(root, plan)
    block = (TEMPLATES / "agents-block.md").read_text(encoding="utf-8")
    update_block(root / "AGENTS.md", block, plan)
    for f in sorted({INSTRUCTIONS[x] for x in agents if x in INSTRUCTIONS}):
        update_block(root / f, REFERENCE, plan)
    if a.gitignore:
        update_gitignore(root, plan)

    print("\n".join(plan.log))
    if not a.dry_run:
        print("\nNext:\n"
              "- restart the agent in this project so it reads the updated instruction files\n"
              "- CLI for any agent: python3 .memory/bin/memtool.py brief")
    return 0


if __name__ == "__main__":
    sys.exit(main())
