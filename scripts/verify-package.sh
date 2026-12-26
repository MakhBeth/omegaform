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
skill=node_modules/@omega-effect/form/skills/omegaform/SKILL.md
example() { awk -v n="$2" '/^```ts$/ { i++; on = 1; next } /^```$/ { on = 0 } on && i == n' "$1"; }
example "$skill" 1 > skill.ts
{ echo 'import { OmegaForm } from "@omega-effect/form"; import { Schema } from "effect"'; example "$skill" 2; echo "export { CvForm }"; } > skill-file.ts
grep -q SignupPage skill.ts
mkdir quick-start
sed 's|../../src/index.ts|@omega-effect/form|' "$quick_start/signup.ts" > quick-start/signup.ts
example "$quick_start/quick-start.mdx" 1 > quick-start/main.ts
grep -q mountEffect quick-start/main.ts
./node_modules/.bin/tsc
./node_modules/.bin/oxlint --deny-warnings page.ts skill.ts skill-file.ts quick-start
if ./node_modules/.bin/oxlint lint/bad.ts > lint.txt; then echo "oxlint accepted lint/bad.ts"; exit 1; fi
grep -q "omega-form(require-root-part)" lint.txt
node render.ts
./node_modules/.bin/vite build
grep -q "omega-form" dist/assets/*.css
