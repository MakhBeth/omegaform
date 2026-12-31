/** Whether the values are right, for a page that shows more or less by it. */
import { Result } from "effect"
import type { Inside } from "./form.ts"

/** `undefined` until they are checked. Don't disable the submit button with it: people submit to see what to fix. */
export const isValid = ({ form, model }: Pick<Inside, "form" | "model">): boolean | undefined =>
  model.submitted || model.checked === true
    ? Result.isSuccess(form.check(model.draft)) && form.lacks?.(model) !== true
    : undefined
