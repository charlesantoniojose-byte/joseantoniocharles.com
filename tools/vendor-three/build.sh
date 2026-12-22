#!/bin/bash
# Rebuild js/lib/three-drum.min.js. Run only when upgrading Three.js; the site itself has no build step.
# Needs Node and network access. Pin versions here and in js/lib/THREE-VERSION.txt.
set -euo pipefail
THREE=0.188.0
ESBUILD=0.25.0
HERE="$(cd "$(dirname "$0")" && pwd)"
SITE="$(cd "$HERE/../.." && pwd)"
WORK="$(mktemp -d)"
cp "$HERE/entry.js" "$WORK/"
cd "$WORK"
npm init -y >/dev/null
npm i --silent "three@$THREE" "esbuild@$ESBUILD"
npx esbuild entry.js --bundle --format=esm --minify --target=es2020 --legal-comments=eof --outfile="$SITE/js/lib/three-drum.min.js"
cp node_modules/three/LICENSE "$SITE/js/lib/three-LICENSE.txt"
printf 'three %s (MIT), bundled with esbuild %s from tools/vendor-three/entry.js\nsha256 %s\n' "$THREE" "$ESBUILD" \
  "$(shasum -a 256 "$SITE/js/lib/three-drum.min.js" | cut -d' ' -f1)" > "$SITE/js/lib/THREE-VERSION.txt"
rm -rf "$WORK"
echo "Built $(wc -c < "$SITE/js/lib/three-drum.min.js") bytes"
