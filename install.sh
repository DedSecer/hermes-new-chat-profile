#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
target="${HERMES_HOME:-$HOME/.hermes}/desktop-plugins/new-chat-profile"
mkdir -p "$target"
install -m 644 "$root/desktop/plugin.js" "$target/plugin.js"
printf 'Installed %s\n' "$target/plugin.js"
