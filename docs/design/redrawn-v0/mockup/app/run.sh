#!/bin/bash
# Photographs a throwaway copy of the app with the trial panels and the drawn square. The app itself is never touched.
# bash run.sh <empty work dir> [test name, e.g. "look D"] ; the pictures land in <work dir>/shots.
# It needs ../out/D.png and E.png (the square with its people), drawn by scene.py and draw.py as they were at commit
# 31535c49, before they moved to art/ without the people: git show 31535c49:docs/design/redrawn-v0/mockup/scene.py
set -euo pipefail
export KIT="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(git -C "$KIT" rev-parse --show-toplevel)"
W="$(mkdir -p "$1" && cd "$1" && pwd)"; [ -z "$(ls -A "$W")" ] || { echo "$W is not empty"; exit 1; }
mkdir "$W/app" "$W/shots" "$W/fonts"; git -C "$ROOT" archive HEAD | tar x -C "$W/app"; cd "$W/app"; ln -s "$ROOT/node_modules" node_modules
npm install --silent --no-audit --no-fund --prefix "$W/fonts" @fontsource/rakkas@5.3.1   # SIL Open Font License 1.1
NODE_PATH=node_modules node "$KIT/apply.cjs"
cat "$KIT/look.css" >> src/core/unslop.css
cp "$KIT/shots.spec.ts.txt" tests/e2e/zz-shots.spec.ts
for k in D E; do cp "$KIT/../out/$k.png" "public/look-$k.jpg"; done   # the browser reads the picture type from its bytes
cp "$KIT/face.jpg" public/face-D.jpg
sed -i 's/npm run build/npx vite build/' playwright.config.ts
SHOTS="$W/shots" npx playwright test zz-shots --trace off --reporter=line --workers=4 ${2:+-g "$2"} | tail -5; ls "$W/shots"
