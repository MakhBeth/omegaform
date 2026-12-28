import { DateTime, Option } from "effect"
import { Component } from "effect/ui"
import { OmegaForm } from "../../src/index.ts"
import "./calendar.css"

const Month = Component.lazy("Month", () => import("./calendar-month.ts").then((module) => module.Month))

export const calendar = OmegaForm.renderer<string>((h, f) =>
  f.wrap(
    f.control(h.fieldset.class("visit-calendar"))
      .attrs({ tabindex: "-1", "aria-labelledby": f.labelId, "aria-required": undefined })
      .on("focusout", ({ within }) => within ? undefined : f.blur())
      .children(
        Month(h, {
          props: {
            value: f.value ? Option.getOrNull(DateTime.make(f.value)) : null,
            today: DateTime.removeTime(DateTime.setZone(DateTime.nowUnsafe(), DateTime.zoneMakeLocal())),
            disabled: f.attrs.disabled !== undefined,
            readOnly: f.attrs.readonly !== undefined
          },
          onEmit: { Chose: ({ day }) => f.change(day) },
          // While the calendar loads, or when it can't, people write the day.
          fallback: () =>
            h.input
              .attrs({ type: "date", "aria-labelledby": f.labelId, disabled: f.attrs.disabled, readonly: f.attrs.readonly })
              .value(f.value ?? "")
              .on("change", ({ value }) => f.change(value))
        })
      )
  )
)
