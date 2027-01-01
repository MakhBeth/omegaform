import { emailWords } from "../core/form/email-words.ts"
import type * as Public from "./input-types.ts"
import { typing } from "./attrs.ts"
import { marked } from "./classes.ts"
import { callWith, type Draw, drawText, type Kit, typed } from "./input.ts"

const drawEmail = /* @__PURE__ */ drawText("email", { ...typing, autocomplete: "email" })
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
      .on("change", onInput)
      .on("blur", field.blur)
  )
}

export const emailKit: Kit = { draw: drawEmail, words: emailWords }
export const telKit: Kit = { draw: drawTel }
export const urlKit: Kit = { draw: drawUrl }
export const searchKit: Kit = { draw: drawSearch }
export const colorKit: Kit = { draw: drawColor }
export const textareaKit: Kit = { draw: drawTextarea }

/* @__NO_SIDE_EFFECTS__ */
export const email: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(emailKit, args)

/* @__NO_SIDE_EFFECTS__ */
export const tel: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(telKit, args)

/* @__NO_SIDE_EFFECTS__ */
export const url: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(urlKit, args)

/* @__NO_SIDE_EFFECTS__ */
export const search: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(searchKit, args)

/** A color, as `#rrggbb`. */
/* @__NO_SIDE_EFFECTS__ */
export const color: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(colorKit, args)

/* @__NO_SIDE_EFFECTS__ */
export const textarea: Public.TextareaInput = (...args: ReadonlyArray<unknown>) => callWith(textareaKit, args)
