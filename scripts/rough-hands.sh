#!/usr/bin/env bash
# Rough hands on the screens a change touches, before the pull request opens (#1449): a double
# tap and Enter held down on each button and link, and text at 200% on a small phone.
#   bash scripts/rough-hands.sh wardrobe market
# The names are the screens in tests/e2e/screens.ts. It adds to the tests, review and play.
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -gt 0 ] || { echo "name the screens: the first word of each line of the table in tests/e2e/screens.ts" >&2; exit 2; }
names=$(IFS='|'; echo "$*")
ROUGH="^($names)\$" exec npx playwright test -c tests/rough-hands/playwright.config.ts --trace off
