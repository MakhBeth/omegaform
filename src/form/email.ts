/** An email address. */
import { emailWords } from "../core/form/email-words.ts"
import type * as Public from "./input-types.ts"
import { typing } from "./attrs.ts"
import { callWith, drawText, type Kit } from "./input.ts"

const drawEmail = /* @__PURE__ */ drawText("email", { ...typing, autocomplete: "email" })

export const emailKit: Kit = { draw: drawEmail, words: emailWords }

/* @__NO_SIDE_EFFECTS__ */
export const email: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(emailKit, args)
