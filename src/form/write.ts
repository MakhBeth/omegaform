/** Writes a field from elsewhere on the page. */
import { ask, change } from "./form.ts"

/** `byPage`, so that a form doesn't take it for somebody who is writing. */
const byPage = true

/**
 * The message that does it: `$.send(AddressForm, write("city", "Roma"))`. It counts as an edit. The `path` of a row
 * goes on leading to that row when others go.
 */
export const write = <V>(path: string, value: V) => ask(change, { path, value, byPage })
