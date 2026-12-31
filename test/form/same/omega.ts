// Stands in for `OmegaForm`, so that the tests of its forms run on the small one as they are.
import { Predicate, type Schema } from "effect"
import type { OmegaForm as Today } from "../../../src/index.ts"
import { isDate } from "../../../src/core/form/draft.ts"
import { kindAt } from "../../../src/core/form/read.ts"
import { date } from "../../../src/form/date.ts"
import * as Form from "../../../src/form/form.ts"
import * as Input from "../../../src/form/input.ts"
import { Leaving } from "../../../src/form/leaving.ts"
import * as Messages from "../../../src/form/messages.ts"
import { withQuestion } from "../../../src/form/question.ts"
import { Rejected } from "../../../src/form/rejected.ts"
import { clear, reset } from "../../../src/form/reset.ts"
import { withSave } from "../../../src/form/save.ts"
import { time } from "../../../src/form/time.ts"
import { withUnions } from "../../../src/form/unions.ts"
import { write } from "../../../src/form/write.ts"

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

const makeWith = (trans: Messages.Texts) =>
  (name: string, schema: Schema.Codec<unknown, unknown>, { save }: Options = {}) => {
    const messages = Messages.orElse(Messages.make(trans), Messages.english)
    const told = Messages.withMessages(Form.make(name, schema), messages)
    const form = withUnions(withQuestion(told)) as unknown as Form.Form
    const inputOf = (path: string, kind: string | undefined) => {
      const isDay = kindAt(schema.ast, path, undefined)?.leaves.flat().some(isDate) === true
      return kind === "time" ? time : isDay || kind === "date" ? date : Input.text
    }
    return {
      schema,
      write,
      Form: withParts(save === undefined ? form : withSave(form, save)),
      Input: (_: unknown, path: string, { kind, ...options }: Input.Options & { readonly kind?: string } = {}) =>
        inputOf(path, kind)(form as never, path as never, options as never)
    }
  }

const small = {
  init: ({ trans }: { readonly trans?: Messages.Texts } = {}) => ({
    make: makeWith(Predicate.isObject(trans) ? trans : {})
  }),
  make: makeWith({}),
  Leaving,
  Rejected
}

// Only what these tests call.
export const OmegaForm = small as unknown as typeof Today
