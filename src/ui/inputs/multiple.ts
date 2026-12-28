import { Component } from "effect/ui"
import type { Choice } from "../../core/options.ts"
import { renderer } from "../renderer.ts"
import { checkboxesInput } from "./checkboxes.ts"
import { simplerWith } from "./simpler.ts"

const MultipleControl = Component.lazy(
  "OmegaFormMultiple",
  () => import("./multiple-control.ts").then((module) => module.MultipleControl)
)

export const multipleInput = renderer<ReadonlyArray<Choice>>((h, f) => {
  const held: ReadonlyArray<unknown> = Array.isArray(f.value) ? f.value : []
  const chosen = f.options.filter(({ value }) => held.includes(value))
  return f.wrap(
    MultipleControl(h, {
      props: {
        selected: chosen.map(({ key }) => key),
        options: f.options,
        labelId: f.labelId,
        attrs: f.attrs,
        classes: f.classes
      },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      },
      fallback: simplerWith(h, f, chosen, checkboxesInput)
    })
  )
})
