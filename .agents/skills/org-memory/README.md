# org-memory

Долговременная память для ИИ-агентов в обычных org-файлах внутри проекта. Одна и та же память работает в Claude Code, Codex, Cursor, Gemini CLI, OpenCode и GitHub Copilot.

- **CLI** `memtool.py` — нужен только Python 3, работает в любом агенте с терминалом.
- **Инструкции** для агентов в `AGENTS.md`; `CLAUDE.md` и `GEMINI.md` только ссылаются на него (`@AGENTS.md`).

## Установка скилла

Склонируйте репозиторий в папку скиллов вашего агента, например для Claude Code:

```bash
git clone https://git.rggn.org/gagushin/org-memory.git ~/.claude/skills/org-memory
```

Агентам без поддержки скиллов он не нужен: достаточно один раз запустить скрипт ниже, после этого всё необходимое лежит в проекте.

## Создание памяти в проекте

```bash
python3 ~/.claude/skills/org-memory/scripts/init_memory.py /path/to/project
```

Опции:

| Опция | Что делает |
|---|---|
| `--agents auto` | по умолчанию: Claude Code и Copilot, плюс агенты, чьи папки есть в проекте или CLI есть в PATH |
| `--agents all` / `--agents claude,codex,cursor` | явный список: `claude`, `codex`, `cursor`, `gemini`, `opencode`, `copilot` |
| `--gitignore` | добавить `.memory/` в `.gitignore` |
| `--dry-run` | показать, что изменится |

Скрипт можно запускать повторно: файлы памяти не перезаписываются, блоки инструкций обновляются между маркерами.

### Что появляется в проекте

```
.memory/
├── core.org        # факты, предпочтения, правила, люди
├── decisions.org   # решения и их причины
├── tasks.org       # задачи между сессиями
├── journal.org     # журнал сессий
└── bin/
    └── memtool.py  # CLI
AGENTS.md           # блок «Память проекта» — единственный источник инструкций
CLAUDE.md           # только @AGENTS.md (для Claude Code)
GEMINI.md           # только @AGENTS.md (для Gemini CLI)
```

`CLAUDE.md` и `GEMINI.md` создаются только для выбранных агентов и содержат лишь ссылку `@AGENTS.md` между маркерами; Codex, Cursor, OpenCode и Copilot читают `AGENTS.md` напрямую. Если агент уже был запущен, перезапустите его, чтобы он прочитал обновлённые файлы инструкций.

## CLI

```bash
M="python3 .memory/bin/memtool.py"
$M brief                                   # сводка для начала сессии
$M search "postgres"                       # поиск
$M add pref "Ответы на русском, кратко"
$M add dec "Логическая репликация" -b "- Почему: простой < 5 мин"
$M add task "Поднять реплику"
$M set task-002 STATUS waiting
$M done task-002
$M obsolete fact-001 fact-002              # устарело, заменено на fact-002
$M add log "Итоги сессии" -b "- Сделано: …\n- Осталось: [[id:task-003]]"
$M check                                   # проверка формата
$M ui                                      # веб-страница: задачи, история, решения
```

## Веб-интерфейс

```bash
python3 .memory/bin/memtool.py ui          # http://127.0.0.1:8765/
python3 .memory/bin/memtool.py ui --open   # сразу открыть в браузере
```

Простая локальная страница без внешних зависимостей: открытые задачи (выполненные — под раскрывающимся блоком), история сессий, решения и основные факты. Данные читаются из `.memory/` при каждой загрузке страницы, так что достаточно нажать «Обновить», чтобы увидеть новые записи. По умолчанию сервер слушает только `127.0.0.1`; порт и адрес меняются через `--port` и `--host`.

## Формат записи

Каждая запись — плоский заголовок первого уровня, который начинается с ID: так `memtool.py` находит запись по ID, а ссылки `[[id:…]]` не ломаются.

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

Префиксы: `fact-`, `pref-`, `rule-`, `person-` → `core.org`; `dec-` → `decisions.org`; `task-` → `tasks.org`; `log-` → `journal.org`. Состояния задач — только `TODO` и `DONE`, ожидание — свойство `:STATUS: waiting`.
