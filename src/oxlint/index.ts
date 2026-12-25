import { requireRootPart } from "./rules/require-root-part.ts"

interface PublishedRule {
  readonly meta?: { readonly messages?: Readonly<Record<string, string>> }
}

interface PublishedPlugin {
  readonly meta: { readonly name: string }
  readonly rules: Readonly<Record<string, PublishedRule>>
}

// Annotated so that the published types don't name `@oxlint/plugins`.
const plugin: PublishedPlugin = {
  meta: { name: "omega-form" },
  rules: {
    "require-root-part": requireRootPart
  }
}

export default plugin
