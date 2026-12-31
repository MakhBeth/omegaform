/** The parts of a text field you draw yourself, and the branch a union is on. */
import { Predicate } from "effect"
import { isRequired, kindAt, kindOf, placesAt, tagsOf } from "../core/form/read.ts"
import { type At, child, get, type Path } from "../core/path.ts"
import type { Holds, Tagged, TagOf } from "../core/shape.ts"
import type { FieldPart } from "../ui/form.ts"
import { ask, change, type Inside, leave, pathIn } from "./form.ts"
import { labelOf } from "./input.ts"
import type { InView } from "./rows.ts"

interface Options {
  readonly validateOnBlur?: boolean | undefined
}

const partsOf = ({ form, found, model, page }: Inside, given: string, { validateOnBlur }: Options = {}): FieldPart => {
  const path = pathIn(model, given) ?? given
  const [place] = placesAt(form.ast, path, model.draft)
  const held = get(model.draft, path)
  const value = Predicate.isString(held) ? held : ""
  const errors = found.filter((one) => one.path === path).map((one) => form.say?.(one, model, form) ?? "")
  const required = place !== undefined && isRequired(place)
  const [id, errorId] = [page.id("field", given), page.id("error", given)]
  const isWrong = errors.length > 0
  return {
    value,
    label: labelOf(form, path, place && kindOf(place)),
    required,
    errors,
    id,
    errorId,
    input: page.part("input", (b) =>
      b.attrs({
        id,
        name: path,
        type: "text",
        "aria-required": required ? "true" : undefined,
        "aria-invalid": isWrong ? "true" : undefined,
        "aria-describedby": isWrong ? errorId : undefined
      })
        .disabled(model.busy)
        .value(value)
        .on("input", ({ value }) => ask(change, { path: given, value }))
        .on("blur", () => validateOnBlur === true ? ask(leave, { path: given }) : undefined))
  }
}

interface Make {
  <Name extends string, E, T>(
    form: InView<Name, E, T>
  ): <const P extends Path<E>>(path: P & Holds<E, P, string>, options?: Options) => FieldPart
  <const P extends string>(
    path: P,
    options?: Options
  ): <Name extends string, E, T>(
    form: InView<Name, E, T> & (P extends Path<E> ? unknown : { readonly "~NoSuchField": P })
  ) => FieldPart
  <Name extends string, E, T, const P extends Path<E>>(
    form: InView<Name, E, T>,
    path: P & Holds<E, P, string>,
    options?: Options
  ): FieldPart
}

/**
 * The parts of one text field, for markup that an input can't provide. You draw the label and the errors yourself.
 * Prefer `Input`: a summary of errors can't link to a field drawn with this.
 */
/* @__NO_SIDE_EFFECTS__ */
export const make: Make = (...args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types of `Make` say what comes at each place, and what comes back.
  const [first, second, third] = args as ReadonlyArray<never>
  const parts = Predicate.isString(first)
    ? (form: Inside) => partsOf(form, first, second)
    : second === undefined
      ? (path: string, options?: Options) => partsOf(first!, path, options)
      : partsOf(first!, second, third)
  // SAFETY: and they say what comes back.
  return parts as never
}

interface Tag {
  <Name extends string, E, T, const P extends Path<E>>(
    form: InView<Name, E, T>,
    path: P & Tagged<E, P>
  ): TagOf<NonNullable<At<E, P>>> | null
  <Name extends string, E, T>(form: InView<Name, E, T>): TagOf<NonNullable<E>> | null
}

const tagAt = ({ form, model }: Inside, given = ""): { readonly _tag: unknown } | null => {
  const path = pathIn(model, given)
  if (path === undefined) return null
  const held = get(model.draft, child(path, "_tag"))
  const isKnown = kindAt(form.ast, path, model.draft)?.structs.flatMap(tagsOf).some((known) => known === held)
  return isKnown === true ? { _tag: held } : null
}

/** The branch a union is on, or `null` before a choice is made. Without a path, the union the form itself is. */
// SAFETY: it returns one of the tags the schema gives the union at `path`.
export const tag: Tag = tagAt as never
