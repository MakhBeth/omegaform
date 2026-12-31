#!/usr/bin/env bash
set -euo pipefail

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
tarball="$scratch/omega-effect-form.tgz"
quick_start="$PWD/stories/quick-start"

pnpm pack --out "$tarball"
pnpm exec publint run "$tarball" --strict
pnpm exec attw "$tarball" --profile esm-only --exclude-entrypoints omega-form.css

cp -R test/consumer "$scratch/consumer"
cd "$scratch/consumer"
# With its real name, the lint of this repository would read it too.
mv oxlintrc.json .oxlintrc.json
npm install --no-audit --no-fund
npm install --no-audit --no-fund --no-save "$tarball"
mkdir quick-start
sed 's|../../src/index.ts|@omega-effect/form|' "$quick_start/signup.ts" > quick-start/signup.ts
awk '/^```ts$/ { on = 1; next } /^```$/ { if (on) exit } on' "$quick_start/quick-start.mdx" > quick-start/main.ts
grep -q mountEffect quick-start/main.ts
./node_modules/.bin/tsc
./node_modules/.bin/oxlint --deny-warnings page.ts quick-start
if ./node_modules/.bin/oxlint lint/bad.ts > lint.txt; then echo "oxlint accepted lint/bad.ts"; exit 1; fi
grep -q "omega-form(require-root-part)" lint.txt
node render.ts
./node_modules/.bin/vite build
grep -q "omega-form" dist/assets/*.css
# The inputs that need the popups of Effect UI load when a form draws them.
ls dist/assets/autocomplete-control-*.js dist/assets/multiple-control-*.js > /dev/null
# An app that imports only `Rejected` doesn't get the form: see scripts/mark-pure.ts.
./node_modules/.bin/vite build -c rejected.config.js
node dist-rejected/rejected.js
grep -q "OmegaForm.focusList" dist/assets/*.js
if grep -q "OmegaForm.focusList" dist-rejected/rejected.js; then echo "Rejected brings the form in the bundle"; exit 1; fi
# Inputs that nobody draws leave the bundle: see the marks in src/form/input.ts.
./node_modules/.bin/vite build -c unused.config.js
if grep -q "OmegaFormControl" dist-unused/unused.js; then echo "Unused inputs stay in the bundle"; exit 1; fi
