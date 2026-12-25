import { DateTime, Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Calendar, CalendarEvents } from "effect/ui/kit"
import { OmegaForm } from "../../src/index.ts"
import "./calendar.css"

const Chosen = UiSchema.TaggedEnum({ Chose: { day: Schema.String } })

const Month = Html.component({
  name: "Month",
  props: Schema.Struct({
    value: Schema.NullOr(Schema.DateTimeUtc),
    today: Schema.DateTimeUtc,
    disabled: Schema.Boolean,
    readOnly: Schema.Boolean
  }),
  model: Schema.DateTimeUtc,
  message: CalendarEvents,
  events: Chosen
}).make({
  init: ({ props }) => props.value ?? props.today,
  update: {
    RequestedMonth: (_, { month }) => month,
    Picked: ($, { date }) => $.emit(Chosen.Chose({ day: DateTime.formatIsoDateUtc(date) }))
  },
  view: (h, month) =>
    Calendar(h, {
      props: { ...h.props, month, locale: "en-GB" },
      onEmit: (event) => event,
      view: (cal) => {
        const [page] = cal.months
        return cal.root(h.div).children(
          h.div.class("month-nav").children(
            cal.previous(h.button).children("‹"),
            page.heading(h.strong).children(page.title),
            cal.next(h.button).children("›")
          ),
          page.grid(h.table).children(
            h.thead(
              h.tr(...cal.weekdays.map((day, index) => cal.weekday({ element: h.th, index }).children(day.short)))
            ),
            h.tbody(...page.weeks.map((week) =>
              h.tr(...week.map((date) =>
                page.cell({ element: h.td, date }).children(
                  page.day({ element: h.button, date }).children(String(DateTime.getPartUtc(date, "day")))
                )
              ))
            ))
          )
        )
      }
    })
})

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
          onEmit: { Chose: ({ day }) => f.change(day) }
        })
      )
  )
)
