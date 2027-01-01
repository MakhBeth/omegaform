import { Predicate } from "effect"
import { isRequired, kindAt, kindOf, placesAt, tagsOf } from "../core/form/read.ts"
import { type At, child, get, type Path } from "../core/path.ts"
import type { Holds, Tagged, TagOf } from "../core/shape.ts"
import type { FieldPart, InView } from "./types.ts"
import { ask, change, type Inside, leave, pathIn } from "./form.ts"
import { labelOf } from "./input.ts"
import { partsAt } from "./parts-at.ts"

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
  const [id, errorId] = [form.idOf?.(path) ?? page.id("field", given), page.id("error", given)]
  const isWrong = errors.length > 0
  const onInput = ({ value }: { readonly value: string }) => ask(change, { path: given, value })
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
        .on("input", onInput)
        .on("change", onInput)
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
export const make: Make = (...args: ReadonlyArray<unknown>) => partsAt(partsOf, args)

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
