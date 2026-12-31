/** Writes a field from elsewhere on the page. */
import { ask, change } from "./form.ts"

/** The message that does it: `$.send(AddressForm, write("city", "Roma"))`. It counts as an edit. */
export const write = <V>(path: string, value: V) => ask(change, { path, value })
