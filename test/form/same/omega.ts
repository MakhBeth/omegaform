// Stands in for `OmegaForm`, so that the tests of its forms run on the small one as they are.
import { Predicate, type Schema, SchemaAST as AST } from "effect"
import type { OmegaForm as Today } from "../../../src/index.ts"
import { isDate } from "../../../src/core/form/draft.ts"
import { endOf, kindAt, valuesOf } from "../../../src/core/form/read.ts"
import { autocomplete, autocompleteMultiple } from "../../../src/form/autocomplete.ts"
import { checkbox } from "../../../src/form/checkbox.ts"
import { checkboxes } from "../../../src/form/checkboxes.ts"
import { choiceWith } from "../../../src/form/choice.ts"
import { date } from "../../../src/form/date.ts"
import { errors } from "../../../src/form/errors.ts"
import * as Form from "../../../src/form/form.ts"
import * as Input from "../../../src/form/input.ts"
import { Leaving } from "../../../src/form/leaving.ts"
import * as Messages from "../../../src/form/messages.ts"
import { multiple } from "../../../src/form/multiple.ts"
import { number } from "../../../src/form/number.ts"
import { withQuestion } from "../../../src/form/question.ts"
import { radio } from "../../../src/form/radio.ts"
import { Rejected } from "../../../src/form/rejected.ts"
import { clear, reset } from "../../../src/form/reset.ts"
import { withSave } from "../../../src/form/save.ts"
import { select } from "../../../src/form/select.ts"
import { status } from "../../../src/form/status.ts"
import { time } from "../../../src/form/time.ts"
import { withUnions } from "../../../src/form/unions.ts"
import { write } from "../../../src/form/write.ts"
import { renderer } from "../../../src/ui/renderer.ts"

interface Options {
  readonly save?: never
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
        view: (parts) => drawing.view({ ...parts, reset: reset(parts), clear: clear(parts) })
      })
    }
  })

type Drawer = (...args: ReadonlyArray<unknown>) => unknown

const builtins = new Map(Object.entries({
  autocomplete,
  autocompletemultiple: autocompleteMultiple,
  boolean: checkbox,
  checkboxes,
  date,
  multiple,
  number,
  radio,
  select,
  time
}))

/** The kind that draws a field when nobody gives one. */
const kindIn = ({ ast }: Schema.Top, path: string): string => {
  const kind = kindAt(ast, path, undefined)
  if (kind === undefined) return "string"
  if (kind.leaves.flat().some(isDate)) return "date"
  if (kind.list !== undefined) return "checkboxes"
  if (valuesOf(kind).length > 0) return "radio"
  const [leaf = []] = kind.leaves
  return AST.isNumber(endOf(leaf)) ? "number" : AST.isBoolean(endOf(leaf)) ? "boolean" : "string"
}

const makeWith = (trans: Messages.Texts, inputs: Readonly<Record<string, unknown>> = {}) =>
  (name: string, schema: Schema.Codec<unknown, unknown>, { save }: Options = {}) => {
    const messages = Messages.orElse(Messages.make(trans), Messages.english)
    const told = Messages.withMessages(Form.make(name, schema), messages)
    const form = withUnions(withQuestion(told)) as unknown as Form.Form
    const inputOf = (path: string, kind = kindIn(schema, path)): Drawer => {
      const renderer = inputs[kind]
      if (renderer !== undefined) return (...args) => choiceWith(renderer as never, args)
      return (builtins.get(kind) ?? Input.text) as Drawer
    }
    return {
      schema,
      write,
      Form: withParts(save === undefined ? form : withSave(form, save)),
      Errors: errors,
      Status: status,
      Input: (_: unknown, path: string, { kind, ...options }: Input.Options & { readonly kind?: string } = {}) =>
        inputOf(path, kind)(form, path, options)
    }
  }

const small = {
  init: ({ inputs, trans }: { readonly trans?: Messages.Texts; readonly inputs?: {} } = {}) => ({
    make: makeWith(Predicate.isObject(trans) ? trans : {}, inputs)
  }),
  renderer,
  make: makeWith({}),
  Leaving,
  Rejected
}

// Only what these tests call.
export const OmegaForm = small as unknown as typeof Today
