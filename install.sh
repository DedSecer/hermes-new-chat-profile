#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
target="${HERMES_HOME:-$HOME/.hermes}/desktop-plugins/profile-switcher"
mkdir -p "$target"
install -m 644 "$root/plugin.js" "$target/plugin.js"
printf 'Installed %s\n' "$target/plugin.js"
