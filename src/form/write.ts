/** Writes a field from elsewhere on the page. */
import { isNowhere } from "../core/form/row-edits.ts"
import { ask, change, type Step, within } from "./form.ts"

/** `byPage`, so that a form doesn't take it for somebody who is writing. */
const byPage = true

const put: Step<Parameters<typeof change>[1]> = /* @__PURE__ */ within((model, edit, form) =>
  isNowhere(form.ast, model.draft, edit.path) ? { model } : change(model, edit, form)
)

/**
 * The message that does it: `$.send(AddressForm, write("city", "Roma"))`. It counts as an edit. The `path` of a row
 * goes on leading to that row when others go.
 */
export const write = <V>(path: string, value: V) => ask(put, { path, value, byPage })
