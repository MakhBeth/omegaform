import type { Schema } from "effect"
import type { Trans } from "./core/validate.ts"
import { errorsFor } from "./ui/errors.ts"
import { formFor, type SaveWith } from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { statusFor } from "./ui/status.ts"

export { Rejected } from "./ui/form.ts"

/** Sets up OmegaForm once for an app. `trans` translates labels and messages, in English by default. */
export const init = (config: { readonly trans?: Trans } = {}) => ({
  /**
   * Makes the components of a form over `schema`. Call it once per form, outside any component.
   *
   * With `save`, the form saves a valid submit itself: it knows while that goes on, shows what the server
   * rejects, and emits `Submitted` with the result. Without it, `Submitted` carries the decoded value at once.
   */
  make: <const Name extends string, T, E, A = T, R = never>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> } = {}
  ) => {
    const made = formFor(name, schema, { trans: config.trans, ...options })
    return {
      Form: made.Form,
      Input: inputFor(name, made),
      Errors: errorsFor(name, made, config.trans),
      Status: statusFor(name, made, config.trans)
    }
  }
})
