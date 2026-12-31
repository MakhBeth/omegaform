/** What a form says about what is wrong. An input brings the words that only its values need. */
import { dual } from "effect/Function"
import { type Params, resolveTrans, type Trans } from "../core/trans.ts"
import { make, type Messages } from "../Messages.ts"
import { fromSpec, type Spec, type Told } from "./form.ts"
import { issueOf } from "../core/form/issue.ts"
import type { Words } from "../core/form/words.ts"

export { make, orElse, type Texts } from "../Messages.ts"

/** What a text says in English. Every other input brings its own. */
export const english: Messages = /* @__PURE__ */ make({
  "validation.empty": "Enter a value",
  // An input that offers something else than text says what.
  "validation.not_a_valid": ({ type }) => type === undefined ? "Enter a valid value" : undefined,
  "validation.string.minLength": ({ minLength }) => `Enter at least ${minLength} characters`,
  "validation.string.maxLength": ({ maxLength }) => `Enter ${maxLength} characters or fewer`
})

/** A form that says what is wrong with these texts, and with those its inputs bring. */
export const telling = (form: Spec, trans: Trans): Spec => {
  const texts = (key: string, params?: Params, words?: Words) =>
    trans(key, params) ?? (words && resolveTrans(words.texts)(key, params))
  return {
    ...form,
    say: (found, { draft }, { ast }, words) => {
      if (found.message !== undefined) return found.message
      const said = issueOf(found, ast, draft, words?.read)
      const text = said.key === undefined ? undefined : texts(said.key, said.params, words)
      return text ?? ("message" in said ? said.message : said.key)
    },
    texts
  }
}

/** Gives a form its texts. A page draws only a form that has them. */
export const withMessages: {
  (messages: Messages): <F extends { readonly form: Spec }>(form: F) => Told<F>
  <F extends { readonly form: Spec }>(form: F, messages: Messages): Told<F>
} = dual(2, ({ form }: { readonly form: Spec }, messages: Messages) =>
  fromSpec(telling(form, messages["~OmegaForm/Messages"])))
