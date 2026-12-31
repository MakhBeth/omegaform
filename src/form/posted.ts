import { Predicate, Result, Schema } from "effect"
import { View } from "effect/ui"
import type { ValidationIssue } from "../core/issue.ts"
import { onPagePath } from "../core/form/blank.ts"
import { againTexts } from "../core/form/all.ts"
import type { Found } from "../core/form/check.ts"
import { onTheList } from "../core/form/choices.ts"
import { plain } from "../core/form/json.ts"
import { metaOf } from "../core/form/meta.ts"
import { isEdited } from "../core/form/model.ts"
import { errorsOf, type Posted, type PostedEntries, type Read, readPost } from "../core/form/posted.ts"
import { segments } from "../core/path.ts"
import type { Initial } from "../core/shape.ts"
import type * as Public from "./types.ts"
import { isLocked } from "./attrs.ts"
import { fromSpec, type Model, type Spec, stop } from "./form.ts"
import type { DrawWith, Field, Mark } from "./input.ts"

export type { Posted, PostedEntries, Read }

interface Left {
  /** Said in place of what the schema says now: the page doesn't get back what was wrong, such as a password. */
  readonly instead: ReadonlyArray<ValidationIssue>
  readonly rejected: ReadonlyArray<ValidationIssue>
}

const leftIn = (model: Model): ReadonlyArray<readonly [path: string, left: Left]> =>
  Object.entries(model.at["posted"] ?? {}).flatMap(([path, left]) =>
    // SAFETY: only `begin` writes here.
    isEdited(model, path) ? [] : [[path, left as Left] as const]
  )

const saidOf = (issue: ValidationIssue) =>
  issue.key === "validation.again" ? { key: issue.key, message: againTexts[issue.key] } : issue

const same = (one: ValidationIssue, other: ValidationIssue) => JSON.stringify(one) === JSON.stringify(other)

const drawnAgain = (form: Spec, model: Model, posted: Posted): Model => {
  const { baseline, draft, errors, kept, rejected = [] } = posted
  const now = Result.match(errorsOf(form, draft), { onSuccess: () => [], onFailure: (all) => all })
  const instead = errors.filter((error) => !now.some((one) => same(one, error)))
  const refused = rejected.map((error) => ({
    ...error,
    path: kept === undefined ? error.path : onPagePath(kept, error.path)
  }))
  const leftAt = (at: string): Left => {
    const isHere = ({ path }: ValidationIssue) => path === at
    return { instead: instead.filter(isHere), rejected: refused.filter(isHere) }
  }
  const paths = errors.map(({ path }) => path)
  // The page may draw a list as one field: what is wrong with an item is then wrong with the list.
  const onLists = onTheList(form.ast, () => Result.fail(paths.map((path) => ({ path, issues: [] }))), () => true)
  const lists = Result.match(onLists(draft), {
    onSuccess: () => [],
    onFailure: (all) => all.map(({ path }) => path)
  })
  return {
    ...model,
    draft,
    baseline,
    submitted: true,
    checked: true,
    shown: [...new Set([...paths, ...lists])],
    at: { ...model.at, posted: Object.fromEntries([...instead, ...refused].map(({ path }) => [path, leftAt(path)])) }
  }
}

/** What the browser's own post doesn't say, and `read` has to know. */
const marksOf = ({ attrs, kind, path, value }: Field, marked: Mark | undefined) => {
  const [declared] = kind?.steps ?? []
  const isOpen = !isLocked(attrs)
  return [
    // An unticked box sends nothing, as one that isn't on the page.
    ...(isOpen && declared !== undefined && metaOf(declared)?.type === "boolean" ? [["box", ""] as const] : []),
    // `9pm` is a time here, and any text elsewhere.
    ...(isOpen && marked === "time" ? [["time", ""] as const] : []),
    // The fields sent are those of the branch on the page, also when people chose another one.
    ...(isOpen && segments(path).at(-1) === "_tag" ? [["drawn", Predicate.isString(value) ? value : ""] as const] : []),
    // The schema may say it is plain text. Also when it is disabled: its initial value doesn't go back either.
    ...(marked === "secret" || attrs["type"]?.toLowerCase() === "password" ? [["secret", ""] as const] : [])
  ]
}

const draw = ({ draw: before }: Spec): DrawWith => (kit, h, field) => {
  let isWrapped = false
  const wrapped: Field = {
    ...field,
    wrap: (...args) => {
      isWrapped = true
      return field.wrap(...args)
    }
  }
  const drawn = before?.(kit, h, wrapped) ?? kit.draw(h, wrapped)
  const hidden = marksOf(field, kit.mark).map(([name, value]) =>
    h.input.key(`mark-${name}`).attrs({ type: "hidden", name: `${field.path}.${name}`, value })
  )
  if (hidden.length === 0) return drawn
  if (View.isElementBuilder(drawn)) return View.withContent(drawn, hidden)
  // An element around it would come between the page's layout and what a renderer draws by itself.
  return isWrapped ? h.div.children(drawn, hidden) : drawn
}

/** For a form that works before the page's code has loaded, or without it. `Posted.read` reads what it sends. */
export const withPosts = <F extends { readonly form: Spec }>(
  { form }: F
): Public.WithProps<F, Public.PostedProps> =>
  // SAFETY: the form takes and gives the same values.
  fromSpec({
    ...form,
    takesPosts: true,
    props: { ...form.props, from: Schema.optional(Schema.declare((_): _ is Posted => true)) },
    state: form.state ?? plain<Model>(),
    begin: (props, now) => {
      // SAFETY: the schema of `from` is above.
      const { from } = props as typeof props & { readonly from?: Posted }
      const model = form.begin(props, now)
      return from === undefined ? model : drawnAgain(form, model, from)
    },
    draw: draw(form),
    found: (model, now) => {
      const left = leftIn(model)
      const isInstead = ({ path }: Found) => left.some(([at, { instead }]) => at === path && instead.length > 0)
      return [
        ...form.found(model, now).filter((found) => !isInstead(found)),
        ...left.flatMap(([path, { instead, rejected }]) =>
          [...instead, ...rejected].map((said): Found => ({ path, issues: [], said: saidOf(said) }))
        )
      ]
    },
    lacks: (model) => form.lacks?.(model) === true || leftIn(model).some(([, { instead }]) => instead.length > 0),
    // From here on the page itself says what is wrong.
    submit: (model, value, now, props) => {
      const { posted: _, ...at } = model.at
      return form.submit(model.busy ? model : { ...model, at }, value, now, props)
    }
  }) as never

interface Options<E> {
  /** The `initial` the page was drawn with. A field the page doesn't draw keeps its value from here. */
  readonly initial?: Initial<E> | undefined
}

/**
 * Reads what the browser posts when it submits a form by itself, before the page's code has loaded or without
 * JavaScript. It checks the values as a submit on the page does.
 *
 * `state` draws the form again, with what people typed and the errors: pass it to the form as `from`. In it these are
 * empty: a file, a `Schema.Redacted`, a `Schema.RedactedFromValue`, and what people typed in a password input.
 *
 * Anyone can post any field of the schema, also one the page doesn't draw. Names outside the schema are ignored.
 *
 * @example
 * ```ts
 * const posted = Posted.read(ContactForm, await request.formData())
 * if (posted.ok) {
 *   // Save `posted.value`, then redirect with a 303.
 * } else {
 *   // Draw the page again, with `props: { from: posted.state }` on `ContactForm`.
 * }
 * ```
 */
export const read = <Name extends string, T, E>(
  form: Public.Fields<Name, E, T> & { readonly form: Spec },
  data: PostedEntries,
  options?: Options<E>
): Read<T> => {
  const { form: spec } = form
  if (spec.takesPosts !== true) stop(spec, "it needs Form.withPosts")
  // SAFETY: the form checks with its schema.
  return readPost(spec, data, options?.initial) as Read<T>
}
