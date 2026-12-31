/** Secrets in a form: people edit the text, and `Submitted` gives a `Redacted`. */
import { Schema } from "effect"
import { checkFor } from "../core/form/check.ts"
import { hiding, opened, unwrapped } from "../core/form/secrets.ts"
import { fromSpec, type Spec } from "./form.ts"

/** For a schema with a `Schema.Redacted` or a `Schema.RedactedFromValue`. */
export const withSecrets = <F extends { readonly form: Spec }>({ form }: F): F => {
  const ast = opened(form.ast)
  // SAFETY: the form takes and gives the same values, and only its secrets are edited in another way.
  return fromSpec({
    ...form,
    ast,
    // SAFETY: a form takes the text of a secret where its schema has a `Redacted`.
    open: unwrapped as Spec["open"] & {},
    check: hiding(ast, checkFor(Schema.make<Schema.Codec<unknown>>(ast)))
  }) as never
}
