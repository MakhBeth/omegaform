import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { LanguageKey, PageTrans } from "./language-key.ts"

/**
 * Gives `trans` to every form in its `view`, so the same forms work in any language. Changing it updates labels and
 * visible errors, and keeps what people wrote. It goes over the `trans` of `init`, and the one in the props of `Form`
 * goes over both, one message at a time.
 *
 * A form outside it stays in English, without a warning. To make that a compile error, set `trans: "page"` in `extend`.
 *
 * @example
 * ```ts
 * OmegaForm.Language(h, {
 *   props: { trans: locale === "it" ? italian : undefined },
 *   view: () => h.main(SignupPage(h, {}))
 * })
 * ```
 */
export const Language = Html.component({
  name: "OmegaForm.Language",
  props: Schema.Struct({ trans: PageTrans }),
  model: Schema.Null,
  message: Schema.Never,
  shares: { key: LanguageKey, value: ({ props }) => props.trans, schema: PageTrans }
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: () => ({})
})
