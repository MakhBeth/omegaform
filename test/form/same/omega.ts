// Stands in for `OmegaForm`, so that the tests of its forms run on the small one as they are.
import type { Schema } from "effect"
import type { OmegaForm as Today } from "../../../src/index.ts"
import { kitsFor } from "../../../src/form/any.ts"
import { withInputs } from "../../../src/form/autogen.ts"
import { withoutUnfilledRows } from "../../../src/form/blank.ts"
import type { Classes } from "../../../src/form/classes.ts"
import type { TransInput } from "../../../src/core/trans.ts"
import { withLanguage } from "../../../src/form/language.ts"
import { everything } from "../../../src/form/english.ts"
import { errors } from "../../../src/form/errors.ts"
import * as Field from "../../../src/form/field.ts"
import * as Form from "../../../src/form/form.ts"
import { withFollowInitial } from "../../../src/form/follow.ts"
import * as Input from "../../../src/form/input.ts"
import { Leaving } from "../../../src/form/leaving.ts"
import { withClasses, withWrapper } from "../../../src/form/look.ts"
import { type PostedEntries, read, withPosts } from "../../../src/form/posted.ts"
import { withQuestion } from "../../../src/form/question.ts"
import { Rejected } from "../../../src/form/rejected.ts"
import { clear, reset } from "../../../src/form/reset.ts"
import * as Rows from "../../../src/form/rows.ts"
import { withSave } from "../../../src/form/save.ts"
import { withSecrets } from "../../../src/form/secrets.ts"
import { status } from "../../../src/form/status.ts"
import { withUnions } from "../../../src/form/unions.ts"
import { isValid } from "../../../src/form/valid.ts"
import { write } from "../../../src/form/write.ts"
import type { SummaryView } from "../../../src/form/summary.ts"
import { renderer, type Wrapper } from "../../../src/ui/renderer.ts"

interface Options {
  readonly save?: never
  readonly i18nNamespace?: string
  readonly followInitial?: boolean | (() => undefined)
  readonly omitUnfilledRows?: "all" | ReadonlyArray<string>
}

interface Drawing {
  readonly view: (parts: {}) => never
}

/** The view gets the parts that small forms have as functions. */
const withParts = (form: Form.Form) =>
  new Proxy(form, {
    apply: (draw, _, args) => {
      const [h, drawing] = args as unknown as readonly [never, Drawing]
      return draw(h, {
        ...drawing,
        view: (parts) =>
          drawing.view({
            ...parts,
            reset: reset(parts),
            clear: clear(parts),
            isValid: isValid(parts),
            array: Rows.make(parts as never),
            field: Field.make(parts as never),
            tag: (path?: never) => Field.tag(parts as never, path as never)
          })
      })
    }
  })

interface Look {
  readonly inputs?: Readonly<Record<string, never>>
  readonly trans?: TransInput
  readonly classes?: Classes
  readonly wrapper?: Wrapper
  readonly errors?: SummaryView
}

const makeWith = ({ classes, errors: view, inputs = {}, trans, wrapper }: Look) => {
  const kits = kitsFor(inputs)
  const { fields } = withInputs(inputs)
  return (name: string, schema: Schema.Codec<unknown, unknown>, options: Options = {}) => {
    const { followInitial = false, i18nNamespace, omitUnfilledRows, save } = options
    const last = everything["~OmegaForm/Messages"]
    let form = Form.fromSpec(withLanguage(Form.make(name, schema).form, { last, namespace: i18nNamespace, trans }))
    form = withUnions(withQuestion(withSecrets(form)))
    if (omitUnfilledRows !== undefined) form = withoutUnfilledRows(form, omitUnfilledRows)
    if (save !== undefined) form = withSave(form, save)
    if (classes !== undefined) form = withClasses(form, classes)
    if (wrapper !== undefined) form = withWrapper(form, wrapper)
    form = withPosts(form)
    if (followInitial !== false) form = withFollowInitial(form, followInitial === true ? undefined : followInitial)
    const warned = new Set<string>()
    const kitOf = (kind: string | undefined) => {
      const kit = kits(kind)
      if (kit !== undefined) return kit
      if (!warned.has(String(kind))) {
        warned.add(String(kind))
        console.warn(`OmegaForm ${name}: no renderer for the kind "${kind}", drawing a text input`)
      }
      return kits("unknown")!
    }
    return {
      schema,
      write,
      Form: withParts(form),
      Errors: (h: never) => errors(h, view),
      Status: status,
      AutoGen: (_: unknown, options?: never) => fields(form as never, options),
      Input: (_: unknown, path: string, { kind, ...options }: Input.Options & { readonly kind?: string } = {}) =>
        Input.callWith(kitOf(kind), [form, path, options])
    }
  }
}

const small = {
  init: (look: Look = {}) => ({ make: makeWith(look) }),
  renderer,
  make: makeWith({}),
  Leaving,
  Rejected,
  read: (made: { readonly Form: never }, data: PostedEntries, options?: never) => read(made.Form, data, options)
}

// Only what these tests call.
export const OmegaForm = small as unknown as typeof Today
