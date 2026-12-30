# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The author first: the everyday user of their own OpenDoist build on Windows, macOS, Linux (Omarchy) and Android. The same client is shared with other people who run a self-hosted OpenTodo server and want a desktop and phone client for it. No wider audience, and no commercial user base, has been claimed.

## Product Purpose

OpenDoist is a desktop and Android client for a self-hosted OpenTodo server: an independent third-party client with its own interface and visual style. It exists so the author can run their own task system without a SaaS account: every change is visible immediately, saved on the device and sent to the server in order, so the app stays usable offline. Success means daily use with no lost edits and no dependence on the official client.

## Positioning

A personal, independent client, not a commercial competitor to the official OpenTodo client. Its distinguishing combination is a full task workflow (Today, Upcoming, projects and sections, board view, labels, priorities, quick add, keyboard operation) on top of the OpenTodo REST API with an offline-first change queue.

## Operating Context

- The user runs their own OpenTodo server, usually on a home network or localhost, and connects by server address with email/password (client-issued token, 2FA) or a pre-issued API token.
- One React build ships through Tauri (Rust) on Windows, macOS, Linux (Omarchy) and Android, and through Vite for browser development. The native side adds system notifications, the Android home-screen widget and system bars.
- Work happens online and offline. The app polls every 30 s on screen and every 5 min while hidden, and refreshes on focus and network recovery.
- Reminders and notifications are part of daily use: the desktop app shows them even with the window closed (tray on Windows and Linux, Dock on macOS, Done/Snooze actions), Android schedules system alarms for the next seven days without a push service.
- The interface language is English; the README and project explanation are in Russian.
- Releases are built in GitHub Actions and installed from GitHub releases; the installed desktop app updates itself from those releases.

## Capabilities and Constraints

Confirmed functionality: sidebar navigation (Add task, Search, Inbox, Today, Upcoming, Calendar, Filters & Labels, Completed, project tree with counts); Today with an Overdue block and Reschedule; Upcoming week strip; Calendar month grid with dated tasks and date selection for quick add; project sections in list and board layouts with drag between sections; task rows with priority ring, date colors, labels, subtasks, project, hover actions and an unsent marker; quick add with recognized `tomorrow 5pm p1 #Project/Section @label every monday` tokens; task detail with description, subtasks, comments and right-hand properties; completion with Undo, recurring tasks and subtask cascade; light and dark themes; an optional simple mode with a terminal-like look, in both themes; responsive phone layout with slide-out menu, floating add button and bottom sheet; offline status bar with pending count, last sync and retry; keyboard model (J/K, Enter, Space, E, T, 1–4, multi-select, bulk actions); desktop self-update; Android widget.

Constraints:

- REST-only integration following OpenTodo's `build-a-client` path: Bearer token, `Idempotency-Key` on create, server-side quick-add parsing when online.
- The client must not require changes to the OpenTodo server.
- Known limits: natural-language parsing is server-side (en, de, es, fr, it, nl, pl, pt, tr); comments need a network; end-to-end encrypted fields (`enc:v1:…`) are unsupported; the token lives in `localStorage`; no drag-to-reorder inside lists, no query-based filters, no attachments.
- English UI, Russian docs, light/dark themes and the keyboard-first model are current behavior; only REST compatibility and offline-first behavior were confirmed as binding constraints.
- Deliberately undecided: whether the app should ever grow beyond the author's personal use, store distribution, marketing, or support commitments.

## Brand Commitments

- Name: OpenDoist.
- OpenDoist is a standalone third-party client with its own style; it does not imitate other task apps. Icons and visual identity are the project's own.
- The existing implementation is the incumbent look to preserve in refinements; it is not a binding brand rule.

## Evidence on Hand

- `README.md`: feature list, offline queue behavior, build and release process, known limitations (Russian).
- `.impeccable/audit/` and `.impeccable/critique/`: real browser and desktop app checks at 1184, 390 and 320 CSS px, both themes, with findings and scores.
- No testimonials, user counts, benchmarks, pricing, press or customer evidence exists; future work must not invent them.

## Product Principles

1. Never lose a change. Every edit appears at once, survives a restart in the queue, and reaches the server in order.
2. Fit the server, don't fork it. Stay on the OpenTodo REST contract; the client adapts, the server does not.
3. Personal utility beats product surface. Optimize for one person's daily use, not for growth, marketing or parity claims.
4. Be honest about sync. Offline, pending and failed states are shown plainly; refusing an edit is better than silently dropping it.
