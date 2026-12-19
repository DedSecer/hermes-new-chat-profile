# New Chat Profile

English | [简体中文](./README.zh-CN.md)

Displays the active profile (such as `Profile default`) and a Project chooser in the center of a new chat or empty session in Hermes Desktop. Select a profile to start a fresh draft on that backend, or select a Project to start a new session at its folder.

![New Chat Profile preview](./docs/preview.png)

The following screenshots use generic labels and contain no personal conversation content, account identifiers, or local filesystem paths.

| Profile picker | Project picker |
| --- | --- |
| ![Profile picker](./docs/profile-picker.png) | ![Project picker](./docs/project-picker.png) |

## Features

- Shows the profile and Project selectors in a chat overlay positioned immediately above the composer, at the upper-left of the input, for fresh drafts and empty sessions.
- Automatically hides once a conversation has an active session with messages.
- Displays each profile's configured model as a subtitle, marks the current profile with a checkmark, and disables re-selecting it.
- Adds a Project button that loads the active gateway's projects and starts a new session with the selected project's folder as explicit `cwd`.
- Built exclusively on `@hermes/plugin-sdk` with English and Chinese localization, keyboard navigation, and `Esc` dismissal — no build step or Node dependencies required.

## Installation

### From Hermes Desktop or CLI

Install directly from GitHub:

```bash
hermes plugins install https://github.com/DedSecer/hermes-new-chat-profile
```

Or install from **Hermes Market → Plugins** (once listed in the official catalog):

```bash
hermes plugins install new-chat-profile
```

### Local development install

Run the helper script from this repository:

```bash
./install.sh
```

This copies `desktop/plugin.js` to `${HERMES_HOME:-$HOME/.hermes}/desktop-plugins/new-chat-profile/plugin.js`. Hermes Desktop hot-reloads changes automatically, or you can trigger **Reload desktop plugins** from the command palette (`⌘K` / `Ctrl+K`).

## Verification

Run the standalone SDK mock test suite:

```bash
node test_suite.mjs
```

Run the official Hermes plugin admission validator:

```bash
hermes plugins validate .
```

## Disclosure

- **Desktop-only SDK plugin**: Runs solely inside Hermes Desktop (`desktop/plugin.js`) using `@hermes/plugin-sdk`, `react`, and `react/jsx-runtime`. Declares no agent tools, hooks, middleware, or environment variables.
- **Data access**: Reads active profile/session/cwd atoms from `host.state`, queries profiles via `host.profiles.list()` and Projects via `host.request('projects.tree')`, opens profile drafts via `host.newChat(name)`, and starts project sessions through `session.create` followed by `host.openSession()`.
- **Network, credentials, and telemetry**: Makes no external network calls, reads or stores no credentials, runs no shell commands, and sends no telemetry.

## License

[MIT](./LICENSE)
