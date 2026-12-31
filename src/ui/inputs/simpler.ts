import { AsyncResult } from "effect/reactivity"
import type { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { FieldOption } from "../../core/options.ts"
import { marked } from "../../form/classes.ts"
import { sentWith } from "../options.ts"
import type { Drawn, Field, InputMessage, Renderer } from "../renderer.ts"

/** What stands in for a control whose code is on its way, or `simpler`, which works, when it doesn't arrive. */
export const simplerWith = <V>(
  h: Html.H<InputMessage>,
  f: Field<V>,
  selected: ReadonlyArray<FieldOption>,
  simpler: Renderer<V>
) =>
  (result: Component.Lazy.Result): Drawn =>
    AsyncResult.isInitial(result)
      ? h.div(
          sentWith(h, f.attrs, selected.map(({ key }) => key)),
          // Locked: the control that takes its place would take the focus away.
          h.select.attrs(marked(f.classes, "input")).attrs(f.attrs).attr("aria-busy", "true").disabled(true).children(
            h.option(selected.map(({ label }) => label).join(", "))
          )
        )
      : simpler.render(h, { ...f, wrap: (control) => control })
