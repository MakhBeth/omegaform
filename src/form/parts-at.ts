/** The three ways of calling a function of a form and a path, as the inputs have them. */
import { Predicate } from "effect"
import type { Inside } from "./form.ts"

/** With both, with the form first, or with the path first. */
export const partsAt = <Options, Parts>(
  partsOf: (form: Inside, path: string, options?: Options) => Parts,
  args: ReadonlyArray<unknown>
): never => {
  // SAFETY: the types of the function say what comes at each place, and what comes back.
  const [first, second, third] = args as ReadonlyArray<never>
  const parts = Predicate.isString(first)
    ? (form: Inside) => partsOf(form, first, second)
    : second === undefined
      ? (path: string, options?: Options) => partsOf(first!, path, options)
      : partsOf(first!, second, third)
  // SAFETY: and they say what comes back.
  return parts as never
}
