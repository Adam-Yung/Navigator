#!/usr/bin/env bash
# The commit gate: tests, lint, types, structure ratchet, docs. Every step must pass; prints GATE-OK last. Run through
# ~/.claude-personal/framework/bin/gate so the commit hook can reuse the pass. Each step is fast and offline.
# Browser tests (npm run test:e2e) need a built extension and a Playwright Chromium, so they are run by hand, not here.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
FW="${CLAUDE_FRAMEWORK:-$HOME/.claude-personal/framework}"
[[ -d $FW/gate ]] || { echo "framework not found at $FW (set CLAUDE_FRAMEWORK)" >&2; exit 1; }

# 1. Tests.
./node_modules/.bin/vitest run --silent

# 2. Lint (warnings as errors) and types.
./node_modules/.bin/biome check --error-on-warnings src/ tests/
./node_modules/.bin/tsc --noEmit -p .

# 3. Structure ratchet: cognitive complexity <= 12 per function in touched files only. Biome has no separate
#    nesting-depth rule; cognitive complexity charges for nesting, so it covers both limits.
files=$("$FW/gate/touched.sh" ts)
[[ -z $files ]] || ./node_modules/.bin/biome lint --config-path=.structure $files

# 4. Docs: brief, links, freshness, map.
python3 "$FW/gate/docgate.py" check .

echo GATE-OK
