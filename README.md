# New Chat Profile

English | [简体中文](./README.zh-CN.md)

Displays the active profile (such as `Profile default`) in the center of a new chat or empty session in Hermes Desktop. Click the pill to list every profile exposed by the connected backend along with its pinned model; selecting another profile opens a fresh draft in that profile.

![New Chat Profile preview](./docs/preview.png)

## Features

- Shows the canonical profile name (including the root `default` profile) centered in empty chats (`chat.empty`) and beneath the composer card on sessionless drafts (`composer.underside`).
- Automatically hides once a conversation has an active session with messages.
- Displays each profile's configured model as a subtitle, marks the current profile with a checkmark, and disables re-selecting it.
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
- **Data access**: Reads active profile/session atoms from `host.state`, queries available profiles via `host.profiles.list()`, and opens new drafts via `host.newChat(name)`.
- **Network, credentials, and telemetry**: Makes no external network calls, reads or stores no credentials, runs no shell commands, and sends no telemetry.

## License

[MIT](./LICENSE)
