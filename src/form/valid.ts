/** Whether the values are right, for a page that shows more or less by it. */
import { Result } from "effect"
import type { Inside } from "./form.ts"
import type { InView } from "./types.ts"

/**
 * `undefined` until the current values are checked. Don't disable the submit button with it: people submit to see what
 * to fix.
 */
export const isValid = <Name extends string, E, T>(view: InView<Name, E, T>): boolean | undefined => {
  // SAFETY: the view of every form has it.
  const { form, model } = view as typeof view & Inside
  return model.checked === true
    ? Result.isSuccess(form.check(model.draft)) && form.lacks?.(model) !== true
    : undefined
}
