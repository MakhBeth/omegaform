// Compile-time checks, run by `pnpm check`: on this many fields a type that reads every path stops TypeScript (TS2589).
import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type Names<Kind extends string> = `${Kind}${0 | 1}${Digit}${Digit}`

const Letter = Schema.Literals(["a", "b"])
const Letters = Schema.Array(Letter)

declare const fields:
  & Readonly<Record<Names<"text">, typeof Schema.String>>
  & Readonly<Record<Names<"number">, typeof Schema.Finite>>
  & Readonly<Record<Names<"flag">, typeof Schema.Boolean>>
  & Readonly<Record<Names<"letter">, typeof Letter>>
  & Readonly<Record<Names<"letters">, typeof Letters>>

const Thousand = Schema.Struct(fields)

const { AutoGen, Input, write } = OmegaForm.init().make("Thousand", Thousand)

declare const h: Html.H<never>

export const cases = () => {
  Input(h, "text000")
  Input(h, "number000", { min: 1 })
  Input(h, "letter000", { options: [{ value: "a", label: "A" }] })
  Input(h, "letter000", { kind: "radio" })
  Input(h, "letters000", { kind: "autocompletemultiple", options: [{ value: "b", label: "B" }] })
  Input(h, "text000", { kind: "select", options: [{ value: "x", label: "X" }] })
  // @ts-expect-error not in the list
  Input(h, "letter199", { options: [{ value: "x", label: "X" }] })

  AutoGen(h, { omit: ["text000"], draw: { text000: (path) => Input(h, path), text001: () => h.div() } })
  // @ts-expect-error unknown name
  AutoGen(h, { omit: ["nope"] })
  // @ts-expect-error and here
  AutoGen(h, { draw: { nope: () => h.div() } })

  write("text000", "x")
  // @ts-expect-error a number is not text
  write("text000", 1)
}
