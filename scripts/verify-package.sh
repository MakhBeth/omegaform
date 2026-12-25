#!/usr/bin/env bash
set -euo pipefail

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
tarball="$scratch/omega-effect-form.tgz"

pnpm pack --out "$tarball"
pnpm exec publint run "$tarball" --strict
pnpm exec attw "$tarball" --profile esm-only --exclude-entrypoints omega-form.css

cp -R test/consumer "$scratch/consumer"
cd "$scratch/consumer"
npm install --no-audit --no-fund
npm install --no-audit --no-fund --no-save "$tarball"
./node_modules/.bin/tsc
node render.ts
./node_modules/.bin/vite build
grep -q "omega-form" dist/assets/*.css
