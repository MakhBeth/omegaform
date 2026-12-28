import { Component } from "effect/ui"
import type { Choice, FieldOption } from "../../core/options.ts"
import { type Field, renderer } from "../renderer.ts"
import { checkboxesInput } from "./checkboxes.ts"
import { selectInput } from "./select.ts"
import { simplerWith } from "./simpler.ts"

const AutocompleteControl = Component.lazy(
  "OmegaFormAutocomplete",
  () => import("./autocomplete-control.ts").then((module) => module.AutocompleteControl)
)

/** As they were picked: Backspace takes out the last one. */
const chosenOf = ({ options }: Pick<Field<never>, "options">, held: ReadonlyArray<unknown>): ReadonlyArray<FieldOption> =>
  held.flatMap((value) => options.find((option) => option.value === value) ?? [])

const propsOf = (
  { attrs, classes, labelId, options, texts }: Pick<Field<never>, "options" | "texts" | "labelId" | "attrs" | "classes">,
  chosen: ReadonlyArray<FieldOption>
) => ({ selected: chosen.map(({ key }) => key), options, texts, labelId, attrs, classes })

export const autocompleteInput = renderer<Choice>((h, f) => {
  const chosen = chosenOf(f, [f.value])
  return f.wrap(
    AutocompleteControl(h, {
      props: { multiple: false, ...propsOf(f, chosen) },
      onEmit: {
        Changed: ({ value: [value] }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      },
      fallback: simplerWith(h, f, chosen, selectInput)
    })
  )
})

export const autocompleteMultipleInput = renderer<ReadonlyArray<Choice>>((h, f) => {
  const chosen = chosenOf(f, Array.isArray(f.value) ? f.value : [])
  return f.wrap(
    AutocompleteControl(h, {
      props: { multiple: true, ...propsOf(f, chosen) },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      },
      fallback: simplerWith(h, f, chosen, checkboxesInput)
    })
  )
})
