/** Text of a kind the browser knows something about: another keyboard, a suggestion, a box with more lines. */
import type * as Public from "../Input.ts"
import { typing } from "./attrs.ts"
import { marked } from "./classes.ts"
import { callWith, type Draw, drawText, type Kit, typed } from "./input.ts"

const drawTel = /* @__PURE__ */ drawText("tel", { ...typing, autocomplete: "tel" })
const drawUrl = /* @__PURE__ */ drawText("url", { ...typing, autocomplete: "url" })
const drawSearch = /* @__PURE__ */ drawText("search", typing)
const drawColor = /* @__PURE__ */ drawText("color", { size: undefined })

const drawTextarea: Draw = (h, field) => {
  const { onInput, text } = typed(field)
  return field.wrap(
    field.control(h.textarea.attrs({ ...marked(field.classes, "input"), ...typing }))
      .value(text)
      .on("input", onInput)
      .on("blur", field.blur)
  )
}

export const telKit: Kit = { draw: drawTel }
export const urlKit: Kit = { draw: drawUrl }
export const searchKit: Kit = { draw: drawSearch }
export const colorKit: Kit = { draw: drawColor }
export const textareaKit: Kit = { draw: drawTextarea }

/** A telephone number. */
/* @__NO_SIDE_EFFECTS__ */
export const tel: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith(telKit, args)

/** An address on the web. */
/* @__NO_SIDE_EFFECTS__ */
export const url: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith(urlKit, args)

/** What to look for. */
/* @__NO_SIDE_EFFECTS__ */
export const search: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith(searchKit, args)

/** A color, as `#rrggbb`. */
/* @__NO_SIDE_EFFECTS__ */
export const color: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith(colorKit, args)

/** Text of several lines. */
/* @__NO_SIDE_EFFECTS__ */
export const textarea: typeof Public.textarea = (...args: ReadonlyArray<unknown>) => callWith(textareaKit, args)
