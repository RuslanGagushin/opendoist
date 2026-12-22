<div align="center">

<img src="public/icon.png" alt="OpenDoist icon" width="112" height="112">

# OpenDoist

**Tasks, projects, and a calendar for your OpenTodo server.**

OpenDoist is an independent client for [OpenTodo](https://github.com/OpenTodoApp/OpenTodo) with its own design. Plan your day on desktop or mobile and keep working offline. The app sends your changes to the server when you reconnect.

[![Latest release](https://img.shields.io/github/v/release/RuslanGagushin/opendoist?sort=semver&label=release&color=3b82f6)](https://github.com/RuslanGagushin/opendoist/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/RuslanGagushin/opendoist/build.yml?branch=main&label=build&logo=githubactions&logoColor=white)](https://github.com/RuslanGagushin/opendoist/actions/workflows/build.yml)
[![Contract tests](https://img.shields.io/github/actions/workflow/status/RuslanGagushin/opendoist/contract.yml?branch=main&label=contract%20tests&logo=githubactions&logoColor=white)](https://github.com/RuslanGagushin/opendoist/actions/workflows/contract.yml)
[![Downloads](https://img.shields.io/github/downloads/RuslanGagushin/opendoist/total?label=downloads&color=8b5cf6)](https://github.com/RuslanGagushin/opendoist/releases)

[![Windows](https://img.shields.io/badge/Windows-x64-0078D4?logo=windows&logoColor=white)](https://github.com/RuslanGagushin/opendoist/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-Apple%20silicon-000000?logo=apple&logoColor=white)](https://github.com/RuslanGagushin/opendoist/releases/latest)
[![Android](https://img.shields.io/badge/Android-6.0%2B-3DDC84?logo=android&logoColor=white)](https://github.com/RuslanGagushin/opendoist/releases/latest)

[**Download**](https://github.com/RuslanGagushin/opendoist/releases/latest) · [Features](#features) · [Screenshots](#screenshots) · [Install](#install) · [Development](#development)

<img src="docs/screenshots/today-light.png" alt="Today view with overdue and today's tasks next to the sidebar" width="100%">

</div>

## Features

- **Plan your day.** Use Inbox, Today, Upcoming, and a month calendar. Organize projects into sections and switch between list and board views.
- **Add tasks quickly.** Press `Q` and type something like `Review draft tomorrow 5pm p1 @focus`. OpenDoist highlights the date, priority, and label it recognizes.
- **Work offline.** New tasks and edits appear immediately on your device. The client sends them in order when you reconnect.
- **Set reminders.** Get notifications on Windows, macOS, and Android. The Android home screen widget shows your chosen list and lets you complete tasks directly.
- **Use the keyboard.** Search, navigate, edit, select multiple tasks, and apply bulk actions. Press `?` to see all shortcuts.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/today-dark.png" alt="Today's task list in dark mode"><br><sub><b>Dark mode.</b> Today's plan with overdue tasks on top.</sub></td>
    <td width="50%"><img src="docs/screenshots/calendar.png" alt="Calendar month with each day's tasks in its cell"><br><sub><b>Calendar.</b> The whole month at a glance. Plan dateless tasks from the side.</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/phone-today.png" alt="Mobile Today view with due-today, overdue and this-week chips"></td>
    <td width="33%"><img src="docs/screenshots/phone-calendar.png" alt="Mobile month calendar with the selected day's tasks below the grid"></td>
    <td width="33%"><img src="docs/screenshots/phone-lists.png" alt="Mobile Lists tab with Inbox and projects as cards"></td>
  </tr>
</table>

<p align="center"><sub><b>On mobile.</b> Four tabs: Today, Upcoming, Calendar (the month, with dateless tasks in the “To plan” sheet), and Lists with Inbox and every project.</sub></p>

## Install

Download the file for your platform from the [latest release](https://github.com/RuslanGagushin/opendoist/releases/latest).

| Platform | File | How to install |
| --- | --- | --- |
| Windows x64 | `OpenDoist-Setup-<version>.exe` | Run the installer. |
| macOS, Apple silicon | `OpenDoist-<version>-arm64.dmg` | Open the disk image and drag OpenDoist into Applications. |
| Android 6.0+ | `OpenDoist-<version>.apk` | Open the APK on your phone and allow installs from that source if Android prompts you. |

On first launch, enter your [OpenTodo](https://github.com/OpenTodoApp/OpenTodo) server address and sign in with your email and password. OpenDoist supports two-factor authentication and creates an API token when you sign in. You can also paste an existing token from **Settings → Integrations → API tokens** on your server.

## How the client works

One React codebase runs in every environment.

| Environment | Shell | HTTP transport |
| --- | --- | --- |
| Windows, macOS | Electron (`electron/`) | `net.fetch` in the main process, with no CORS restrictions or `Origin` header |
| Windows, macOS (preview, replaces Electron later) | Tauri 2 (`src-tauri/`) | `reqwest` in Rust (`src-tauri/core`), with the same rules |
| Android | Capacitor (`android/`) | Native `CapacitorHttp` |
| Browser (development) | Vite | Dev server proxy (`/__ot` in `vite.config.ts`) |

The client follows OpenTodo's **REST-only** integration. It authenticates with a bearer token, sends an `Idempotency-Key` on create requests, and uses `POST /api/v1/quick-add/parse` to parse quick-add text. [OpenTodo client guide](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/build-a-client.md)

The client keeps a local copy of your data. Changes appear immediately and go into an outbox (`ot.outbox`), which sends them in order when the server is reachable.

### Syncing changes from other devices

- **Live updates** use `GET /api/v1/sync/events`. The server signals when something changes, and OpenDoist fetches the changes. The stream works on Windows, macOS, and in the browser. Android polls because its native HTTP transport does not support streaming responses.
- **Incremental sync** uses `POST /api/v1/sync` with a saved cursor to fetch changes from the server's log. The client still writes changes through REST.
- **Full refresh** fetches all lists through REST on launch, at sign-in, when you select **Refresh**, every 30 minutes as a consistency check, and when incremental sync cannot resume after a backup restore or an error.
- **Fallback polling** runs every 30 seconds without a live stream and every 5 minutes with a live stream or when the window is hidden. The client also checks when the window regains focus or the device reconnects.

### How the outbox works

- The client applies changes to the local copy and saves them in the outbox across restarts.
- New tasks, projects, sections, and labels get temporary `tmp:…` IDs. Once the server creates an item, the client replaces its temporary ID in the local data, queued operations, and the open view.
- An `Idempotency-Key` lets the client retry create requests after a dropped connection without creating duplicates.
- The outbox retries network failures and HTTP 5xx, 408, and 429 responses with increasing delays of up to 60 seconds. On a permanent 4xx failure, the client drops the change, shows the reason, and reloads the server data.
- If the server works but keeps failing on one change, the banner names that change and offers to skip it, so the ones behind it can go.
- When the server refuses a new project, its tasks go to the Inbox.
- The client reapplies pending changes on top of the data it fetches from the server, so they stay visible until sent.
- The outbox belongs to a server and account. It survives signing out and back in to the same account. Signing in to another account clears it.
- If two devices edit the same field, the last change to reach the server wins.

## Views and controls

- **Sidebar.** Add Task, Search, Inbox, Today, Upcoming, Calendar, Filters & Labels, Completed, and a project tree with nested projects and task counts.
- **Today, Upcoming, and Calendar.** Today shows a two-week strip, a daily summary, and overdue tasks. Upcoming shows the next few days. Calendar shows the month and, on mobile, the selected day's task list.
- **Projects.** Organize tasks into sections, use list or board view, drag cards between sections, and show completed tasks.
- **Task rows.** Each row includes a round priority-colored checkbox, due date, labels, subtasks, project, and actions on hover. Overdue dates are red, today's dates are green, and an indicator marks changes waiting to sync.
- **Quick Add and inline editing.** Press `Q` and enter text such as `tomorrow 5pm p1 #Project/Section @label every monday`. Use the date, priority, and label chips and the project and section picker to adjust the result. The local parser supports English expressions offline (`src/lib/quickadd.ts`). The server refines the result when reachable.
- **Task details.** View the title, description, subtasks, and comments. The side panel holds the project, due date, recurrence, priority, and labels. Use the up and down arrows to move between tasks.
- **Completion.** Undo a completion, work with recurring tasks, and complete subtasks along with their parent.
- **Appearance.** Light and dark themes, an English interface, and a mobile layout with a slide-out menu, floating add button, and bottom sheet.
- **Offline status.** See how many changes are pending, when the last sync ran, and use **Try again** to retry. The server address appears under your account name.
- **Desktop updates.** The app checks GitHub Releases after startup. Download and restart from **Settings → Updates**.
- **Global shortcuts.** `Q` or `A` adds a task, `/` opens search, `M` opens the menu, `G` followed by `I`, `T`, `U`, or `V` jumps to a view, `Ctrl+B` toggles the sidebar, and `?` opens the shortcut list.
- **Task list shortcuts.** Move with `J`, `K`, or the arrow keys. Press `Enter` to open, `Space` or `C` to complete, `E` to edit, `T` to change the date, `1`–`4` to set priority, `.` to open the menu, or `Delete` to remove a task. Use `X`, `Shift` with the arrow keys, or `Shift`-click to select multiple tasks and apply actions from the bar at the bottom.

## Development

You need Node.js 22.12 or later.

```sh
npm ci
npm run dev            # http://localhost:5180
```

### Run a local test server

Build OpenTodo from source with Go 1.27 or later.

```powershell
git clone https://github.com/OpenTodoApp/OpenTodo ..\OpenTodo
cd ..\OpenTodo; $env:CGO_ENABLED=0; go build -o bin\opentodo.exe .\cmd\opentodo
$env:OPENTODO_PORT=8787; .\bin\opentodo.exe
```

The first account you register becomes the owner. You can create this test account on your local server.

```powershell
curl.exe -X POST http://127.0.0.1:8787/api/v1/auth/register -H "content-type: application/json" -d '{\"email\":\"dev@example.test\",\"name\":\"Dev\",\"password\":\"devpass-12345-local\"}'
```

In OpenDoist, use `http://127.0.0.1:8787` as the server address and sign in with `dev@example.test` and `devpass-12345-local`.

### Component tests

`npm run test:ui` draws the React components in jsdom and checks them without a server.

### Contract tests

The contract tests exercise the real API client and state store against an OpenTodo server. They cover sign-in, CRUD, response fields the app reads, recurring tasks, reminders, Quick Add, the `/sync` log and live stream, and how the store syncs changes from another device.

```powershell
npm run test:contract                                           # Version in tests/contract/opentodo-version
$env:OPENTODO_VERSION="latest"; npm run test:contract            # Latest OpenTodo release
$env:OPENTODO_BIN="C:\path\opentodo.exe"; npm run test:contract   # Use an existing binary
npm run test:contract:rust                                      # Through the Tauri app's HTTP (needs Rust)
```

With no `OPENTODO_BIN` set, the runner uses Git and Go to build the server once per version and caches it in `.cache/opentodo/`. Each test run starts the server on a free port with an empty database in a temporary directory and cleans up afterward. Requests go through the desktop app's HTTP transport (`electron/http.cjs`).

The [contract workflow](.github/workflows/contract.yml) tests the pinned version and the latest OpenTodo release on every push and pull request, and on Mondays. It also runs the type check, build, component tests, and Android unit tests. Before upgrading your server, run the tests with `OPENTODO_VERSION=<new version>` and update `tests/contract/opentodo-version` if they pass.

## Build from source

```powershell
npm run electron:dev   # Build and open the desktop app
npm run dist:win       # Build the Windows installer in release/
npm run dist:mac       # Build the Apple silicon DMG on macOS
npm run android:sync   # Build and copy the web assets into android/
npm run android:open   # Open Android Studio, then use Run or Build APK
```

Android builds require Android Studio and JDK 21. The app supports Android 6.0 and later. The manifest allows plain HTTP through `usesCleartextTraffic` for servers on a home network.

### Tauri preview

The desktop app is being moved from Electron to [Tauri 2](https://v2.tauri.app/start/prerequisites/) (Rust). The page is the same: `src/lib/tauri.ts` gives it the `window.otNative` that Electron's preload does.

```powershell
npm run tauri dev                    # Run with live reload
npm run tauri build                  # Installer or DMG in src-tauri/target/release/bundle/
cd src-tauri; cargo test --workspace # Rust tests
```

Not there yet: in-app updates, opening the task from a notification on macOS and its **Done** and **Snooze** buttons, and moving the data over from the Electron app (sign in again). Until then releases are built with Electron. The [Tauri preview workflow](.github/workflows/tauri.yml) builds unsigned previews.

## GitHub Actions builds

Every push to `main` that changes the app runs three jobs in parallel in the [Build apps workflow](.github/workflows/build.yml).

| Job | Runner | Output |
| --- | --- | --- |
| Windows installer | `windows-latest` | `OpenDoist-Setup-<version>.exe` (x64), its `.blockmap`, and `latest.yml` |
| macOS disk image (Apple silicon) | `macos-latest` | `OpenDoist-<version>-arm64.dmg`, `OpenDoist-<version>-arm64.zip`, their `.blockmap` files, and `latest-mac.yml` |
| Android APK | `ubuntu-latest` | `OpenDoist-<commit>.apk` |

Downloads are available for 30 days under **Actions → Build apps → select a run → Artifacts**. Each commit's build runs to completion independently of later pushes. You can also run **Build apps** manually for `main`.

### App signing

Add the full set of secrets for each platform you want to sign under **GitHub → Settings → Secrets and variables → Actions**.

| Secret | Value |
| --- | --- |
| `WINDOWS_CERTIFICATE_BASE64` | Base64-encoded PFX containing the Windows code-signing certificate and private key |
| `WINDOWS_CERTIFICATE_PASSWORD` | PFX password |
| `MACOS_CERTIFICATE_BASE64` | Base64-encoded P12 containing an Apple **Developer ID Application** certificate and private key |
| `MACOS_CERTIFICATE_PASSWORD` | P12 password |
| `APPLE_ID` | Apple Account for notarization |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for that account |
| `APPLE_TEAM_ID` | Apple Developer Team ID |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded PKCS#12 keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Password for both the keystore and the key |
| `ANDROID_KEY_ALIAS` | Key alias in the keystore, such as `opendoist` |

Keep certificates and keys outside the repository. The build verifies timestamped Authenticode signatures on Windows, DMG signing and app notarization on macOS, and APK signing on Android. Use the same permanent Android signing key to update an existing installation and keep a backup of the keystore and password. For a local Android release build, set `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, and `ANDROID_KEY_ALIAS`, then run `./gradlew assembleRelease` from `android/`.

With no signing secrets for a platform, its Actions artifacts are marked `preview`. Windows builds are unsigned, macOS builds use no Developer ID or notarization, and Android builds use a debug key. Publishing requires a release-signed Android APK. Signing is optional for Windows and macOS. A partial set of secrets fails that platform's build.

### Signed updates for macOS preview builds

To enable in-app updates for macOS builds distributed without an Apple Developer ID, generate an Ed25519 key and save its base64-encoded PEM as the GitHub Actions secret `MACOS_UPDATE_PRIVATE_KEY`.

```sh
umask 077
openssl genpkey -algorithm ED25519 -out opendoist-mac-update.pem
base64 < opendoist-mac-update.pem | tr -d '\n' | gh secret set MACOS_UPDATE_PRIVATE_KEY
```

Keep the private key backed up outside the repository. Use the same key for future releases so existing installations can verify updates. CI embeds the public key in preview builds and publishes a signed manifest for the macOS ZIP. Install the first build with the embedded key from its DMG. After that, use **Settings → Updates** to install new versions from the app.

### Releases

The [Release workflow](.github/workflows/release.yml) publishes artifacts from an existing `main` build.

1. Push the changes to `main`. **Build apps** produces the installers and APK.
2. Tag the built commit with the version number. The annotated tag message becomes the release notes.

   ```powershell
   git tag -a v0.5.0 <commit> -m "OpenDoist 0.5.0" -m "What's new..."
   git push origin v0.5.0
   ```

Instead of pushing a tag, you can run **Release** by hand with the version tag, the commit, and the release notes. It creates the tag when the commit is on `main` and `package.json` there has the same version.

**Release** takes the Windows installer, Apple silicon DMG and ZIP, Android APK, and update files (`latest.yml`, `latest-mac.yml`, and `.blockmap` files) from one successful **Build apps** run for the tagged commit. It names the files using the tag version. The APK must be marked `signed`. Windows and macOS also accept `preview` artifacts. Unsigned Windows and macOS builds may trigger SmartScreen or Gatekeeper warnings. The **Contract tests** workflow must have passed on the same commit; its “latest” job only warns. If you push the tag while either is running, the release publishes once both succeed.

The app version, including Android's `versionName`, installer versions, and `latest.yml`, comes from `package.json`. Bump it before pushing the commit you plan to tag, for example with `npm version 0.8.0 --no-git-tag-version`. Release requires the tag to match the app version so installed apps can find the update. CI sets the Android `versionCode` to 10000 plus the **Build apps** run number so each new APK can upgrade the previous one.

For an existing tag, select **Actions → Release → Run workflow**. If the artifacts have expired after 30 days, rerun **Build apps** for that commit from the Actions history first.

### In-app updates

The installed desktop app checks GitHub Releases 20 seconds after launch. If a newer version is available, a notification appears. Use **Settings → Updates** to download and restart, check manually, see download progress, or find the current version.

- Automatic updates are available in installed Windows and macOS builds. The browser, Android, and `npm run electron:dev` show the current version only.
- Windows and macOS builds signed with Developer ID use [electron-updater](https://www.electron.build/auto-update). A downloaded update also installs when you quit normally.
- macOS preview builds with an embedded update key verify the signed manifest and archive before installing. Select **Restart and install** to apply the update.
- **Release** publishes `latest.yml`, `latest-mac.yml`, and `.blockmap` files with the installers. The updater uses these files to find and download the new version.
- Versions published before those files were introduced require a manual update.

## Android widget

The home screen widget lives in `android/app/src/main/java/app/opendoist/client/widget`.

- When adding a widget or tapping its gear icon, choose Today (including overdue tasks), Inbox, Upcoming, or a project. You can set the background opacity separately for each widget.
- Tap the title to open the list in OpenDoist or **+** to add a task to that list. Refresh manually from the widget settings.
- Tap the round, priority-colored checkbox to complete a task. Each row shows the due date and project. Tap the row to open the task.
- The widget follows the system's light or dark theme and uses the system color palette on Android 12 and later.
- The app shares account and task data with the widget through the `OpenDoistWidget` plugin. The widget fetches tasks from the server every 30 minutes and on manual refresh. Tasks completed offline stay in the widget's queue until its next refresh or until the app picks them up into its own outbox.

## Reminders and notifications

- Use **Reminders** in Quick Add or task details to set a reminder when a task is due, 10 or 30 minutes before, 1 or 2 hours before, a day before, or at a specific date and time. The server syncs reminders across devices. Offline changes go into the outbox.
- The client reports the device's time zone to the server and calculates relative reminders from the task's due date and time. It uses 09:00 local time for tasks with a date only.
- **Windows and macOS.** The Electron main process shows system notifications even when the window is closed. The app stays in the Windows system tray or macOS Dock. Click a notification to open the task. On macOS, notifications also offer **Done** and **Snooze 10 min**. Settings include **Keep running in the background** and **Open at login**. If the computer slept through a reminder, it shows on wake if it is less than six hours late.
- **Android.** The phone schedules local alarms for the next seven days. Notifications offer **Done**, which completes the task directly, **Snooze 10 min**, and **Dismiss**. The app fetches reminders from other devices in the background once an hour and reschedules alarms after reboot. Android 13 and later ask for notification permission when you first set a reminder. On Android 14 and later, notifications may arrive a few minutes late without **Alarms & reminders** permission. App settings link to the relevant system page.

## Known limitations

- The server's natural-language parser supports English, German, Spanish, French, Italian, Dutch, Polish, Portuguese, and Turkish. Russian date phrases are currently unsupported.
- Sending comments requires a network connection.
- Fields from end-to-end encrypted accounts arrive as `enc:v1:…` and cannot currently be decrypted in OpenDoist.
- The API token is encrypted with Electron `safeStorage` on Windows and Android Keystore on Android. On macOS and in the browser it stays in `localStorage`: macOS ties its Keychain to the app's signature, which preview builds do not keep between versions.
- Manual drag-to-reorder within lists, query-based filters, and attachments are currently unsupported.
