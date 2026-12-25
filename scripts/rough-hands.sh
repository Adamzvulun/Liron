#!/usr/bin/env bash
# Rough hands on the screens a change touches, before the pull request opens (#1449): a double
# tap, a double click and a held Enter on each button and link.
#   bash scripts/rough-hands.sh wardrobe market [Playwright flags, such as --workers 1]
# The names are the screens in tests/e2e/screens.ts. It adds to the tests, review and play.
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -gt 0 ] || { echo "name the screens: the first word of each line of the table in tests/e2e/screens.ts" >&2; exit 2; }
names=()
while [ $# -gt 0 ] && [[ $1 != -* ]]; do names+=("$1"); shift; done
joined=$(IFS='|'; echo "${names[*]}")
ROUGH="^($joined)\$" exec npx playwright test -c tests/rough-hands/playwright.config.ts --trace off "$@"
