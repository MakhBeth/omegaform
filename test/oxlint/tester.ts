import { RuleTester } from "oxlint/plugins-dev"
import { describe, it } from "vitest"

RuleTester.describe = describe
RuleTester.it = it

export const tester = new RuleTester({ languageOptions: { sourceType: "module", parserOptions: { lang: "ts" } } })

/** A page with one form, `A`, whose view returns `body`. */
export const page = (
  body: string,
  { before = "", parts = "{ root, submit, array, tag }" }: { readonly parts?: string; readonly before?: string } = {}
): string => `${before}\nconst Page = { view: (h) => A.Form(h, { view: (${parts}) => ${body} }) }`
