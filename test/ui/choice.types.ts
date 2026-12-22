// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Trip = Schema.Struct({
  name: Schema.String,
  age: Schema.Finite,
  news: Schema.Boolean,
  country: Schema.NullOr(Schema.Literals(["IT", "DE"])),
  size: Schema.Literals([1, 2]),
  answer: Schema.Literals([true, false]),
  days: Schema.Array(Schema.Literals(["mon", "tue"])),
  tags: Schema.Array(Schema.String),
  rows: Schema.Array(Schema.Struct({ text: Schema.String })),
  any: Schema.Any,
  code: Schema.TemplateLiteral(["a", Schema.String]),
  box: Schema.Struct({ size: Schema.Literals(["s"]) }),
  flags: Schema.Array(Schema.Boolean),
  pair: Schema.Tuple([Schema.Literals(["a", "b"]), Schema.Literals(["a", "b"])])
})

const { Input } = OmegaForm.init().make("TripForm", Trip)

declare const h: Html.H<never>
declare const fetched: ReadonlyArray<{ readonly value: string; readonly label: string }>

declare const loading: { readonly options: typeof fetched } | {}
declare const maybe: typeof fetched | undefined

const x = [{ value: "x", label: "X" }] as const

export const cases = () => {
  Input(h, "news")
  Input(h, "news", { kind: "radio" })
  Input(h, "answer", { kind: "radio" })
  Input(h, "country")
  Input(h, "country", { options: [{ value: "IT", label: "Italy" }] })
  Input(h, "country", { kind: "radio", options: [{ value: "IT", label: "Italy" }] })
  Input(h, "country", { kind: "autocomplete" })
  Input(h, "size")
  Input(h, "box.size")
  Input(h, "days")
  Input(h, "days", { options: [{ value: "mon", label: "Monday" }] })
  Input(h, "days", { kind: "autocompletemultiple" })
  Input(h, "name", { kind: "select", options: fetched })
  Input(h, "age", { kind: "select", options: [{ value: 3, label: "Three" }] })
  Input(h, "days", { kind: "multiple" })
  Input(h, "days", { kind: "checkboxes" })
  Input(h, "tags", { kind: "checkboxes", options: fetched })
  Input(h, "tags", { kind: "multiple", options: fetched })
  Input(h, "flags")
  // @ts-expect-error a tuple has a length of its own
  Input(h, "pair")
  // @ts-expect-error options that may be missing
  Input(h, "name", { kind: "select", options: maybe })
  // @ts-expect-error options that may be missing
  Input(h, "name", { kind: "select", ...loading })
  // @ts-expect-error not in the list
  Input(h, "country", { options: [{ value: "FR", label: "France" }] })
  // @ts-expect-error any text, for a closed list
  Input(h, "country", { options: fetched })
  // @ts-expect-error nothing to choose from
  Input(h, "name", { kind: "select" })
  // @ts-expect-error nothing to choose from
  Input(h, "tags", { kind: "multiple" })
  // @ts-expect-error nothing to choose from
  Input(h, "tags")
  // @ts-expect-error the field holds one value
  Input(h, "country", { kind: "multiple" })
  // @ts-expect-error the field holds one value
  Input(h, "country", { kind: "checkboxes" })
  // @ts-expect-error the field holds several
  Input(h, "days", { kind: "select" })
  // @ts-expect-error rows of structs
  Input(h, "rows")
  // @ts-expect-error rows of structs
  Input(h, "rows", { kind: "multiple", options: x })
  // @ts-expect-error anything at all
  Input(h, "any", { kind: "select", options: x })
  // @ts-expect-error a template literal is no list
  Input(h, "code")
  // @ts-expect-error a text input has no options
  Input(h, "name", { options: x })
  // @ts-expect-error a textarea has no options
  Input(h, "name", { kind: "textarea", options: x })
  // @ts-expect-error a textarea writes any text
  Input(h, "country", { kind: "textarea" })
  // @ts-expect-error a checkbox writes true and false
  Input(h, "name", { kind: "boolean" })
}

export const chips = OmegaForm.renderer<OmegaForm.Choice>((h, f) =>
  f.wrap(h.div(f.options.map(({ label, value }) => h.button.on("click", f.change(value)).children(label))))
)
const Custom = OmegaForm.init({ inputs: { chips } }).make("Custom", Trip)

export const custom = () => {
  Custom.Input(h, "country", { kind: "chips" })
  Custom.Input(h, "name", { kind: "chips", options: fetched })
  // @ts-expect-error nothing to choose from
  Custom.Input(h, "name", { kind: "chips" })
  // @ts-expect-error a value that isn't one of the options
  OmegaForm.renderer<OmegaForm.Choice>((h, f) => f.wrap(h.button.on("click", f.change("IT"))))
}
