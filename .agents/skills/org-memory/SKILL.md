---
name: org-memory
description: Create and use long-term agent memory stored as org-mode files inside a project, shared by any coding agent (Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Copilot) through a CLI. Use when asked to set up, add or create memory for a project ("создай память в проекте", "set up org memory"), or when a project has a .memory/ folder and facts, decisions, tasks or a session log need recalling or saving.
---

# org-memory

Долговременная память агента в обычных org-файлах внутри проекта. Одна и та же память работает для любого агента:

- **CLI** `.memory/bin/memtool.py` — нужен только Python 3; годится для любого агента с терминалом.
- **Инструкции** — блок «Память проекта» в `AGENTS.md` (общий для всех агентов); `CLAUDE.md` и `GEMINI.md` содержат только ссылку `@AGENTS.md`.

## Что появляется в проекте

```
<project>/
├── .memory/
│   ├── core.org  decisions.org  tasks.org  journal.org
│   └── bin/
│       └── memtool.py   # CLI для любого агента
├── AGENTS.md   # блок «Память проекта» — единственный источник инструкций
└── CLAUDE.md / GEMINI.md   # только ссылка @AGENTS.md, для выбранных агентов
```

Всё идемпотентно: файлы памяти не перезаписываются, блоки инструкций обновляются между маркерами `<!-- org-memory:begin/end -->`.

## 1. Создание памяти в проекте

1. Определи корень проекта (текущая папка или `git rev-parse --show-toplevel`). Если неясно — спроси.
2. Если `.memory/` уже есть — не пересоздавай; можно перезапустить скрипт, чтобы обновить `bin/` и инструкции.
3. Запусти (`<skill-dir>` — папка этого скилла):
   ```bash
   python3 <skill-dir>/scripts/init_memory.py <project-root> [--agents auto|all|claude,codex,...]
   ```
   - `--agents auto` (по умолчанию): Claude Code и Copilot всегда, плюс агенты, чьи папки/конфиги есть в проекте или чьи CLI есть в PATH. Если пользователь назвал агентов — передай их списком.
   - `--gitignore` — не коммитить память (по умолчанию она живёт в git вместе с кодом).
   - `--dry-run` — показать изменения.
4. Скажи пользователю перезапустить агента в проекте, если он уже запущен, чтобы тот прочитал обновлённые инструкции.
5. Предложи сразу заполнить `core.org`: спроси о стеке, командах сборки и тестов, правилах и предпочтениях и запиши ответы через `memtool.py add`.

## 2. Работа с памятью

Полный протокол — в `templates/agents-block.md` (он же вставлен в инструкции проекта). Коротко:

| Когда | Команда |
|---|---|
| начало сессии | `python3 .memory/bin/memtool.py brief` |
| перед ответом о прошлом | `memtool.py search "запрос"` |
| новый факт / предпочтение / правило / человек | `memtool.py add fact\|pref\|rule\|person "Название" [-b "- детали"] [--source code] [--confidence medium]` |
| решение | `memtool.py add dec "Название" -b "- Почему: …\n- Отвергнуто: …"` |
| задача | `memtool.py add task "…"`, `done task-003`, `set task-003 STATUS waiting` |
| устарело | `memtool.py obsolete fact-002 fact-007` |
| дополнить запись | `memtool.py append dec-004 "- Связано: [[id:task-003]]"` |
| конец сессии | `memtool.py add log "Кратко" -b "- Сделано: …\n- Решено: …\n- Осталось: …"` |
| после ручных правок | `memtool.py check` |

`memtool.py add` сам выбирает файл, следующий ID, дату и свойства — для записи предпочитай его. Для чтения — `brief`, `search`, `get`, `list`, `open`. Если пользователь хочет посмотреть память сам — предложи `python3 .memory/bin/memtool.py ui` (локальная веб-страница с открытыми задачами, историей и решениями, `--open` открывает браузер).

## Формат записи

- Записи **плоские, первого уровня**, без подзаголовков; новое — в конец файла.
- Заголовок начинается с ID (`* dec-004 …`, у задач `* TODO task-003 …`), чтобы `memtool.py` находил запись по ID.
- Распознаются только `TODO`/`DONE`; ожидание — свойство `:STATUS: waiting`. Тегов в заголовках нет.

```org
* dec-004 Логическая репликация вместо pg_upgrade
:PROPERTIES:
:ID: dec-004
:CREATED: [2026-12-21]
:SOURCE: chat
:CONFIDENCE: high
:END:
- Почему: простой не больше 5 минут
- Связано: [[id:task-002]]
```

Префиксы и файлы: `fact- pref- rule- person-` → core.org, `dec-` → decisions.org, `task-` → tasks.org, `log-` → journal.org.

**Не сохранять:** секреты (пароли, токены, ключи), то, что легко узнать из кода, догадки с низкой уверенностью — их только в журнал. Записи не удалять, а помечать `obsolete`.

## Если memtool недоступен

В крайнем случае — обычное чтение и точечная правка файлов по формату выше. Никогда не переписывай файл памяти целиком; после ручных правок запусти `memtool.py check`.
