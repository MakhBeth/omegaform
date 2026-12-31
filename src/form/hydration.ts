/** A form the server draws goes on in the browser with all its values, also a date, half a number or `undefined`. */
import { plain } from "../core/form/json.ts"
import { fromSpec, type Model, type Spec } from "./form.ts"

/**
 * For a form on a page that the server draws. When the form holds a value that JSON can't say, such as a file, the
 * server logs which one, and the browser draws the form again from `initial`.
 */
export const withHydration = <F extends { readonly form: Spec }>({ form }: F): F =>
  // SAFETY: only the way its state goes to the browser changes.
  fromSpec({ ...form, state: plain<Model>() }) as never
