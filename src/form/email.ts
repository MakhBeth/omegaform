/** An email address. */
import { emailWords } from "../core/form/email-words.ts"
import type * as Public from "../Input.ts"
import { callWith, drawText, typing } from "./input.ts"

const drawEmail = drawText("email", { ...typing, autocomplete: "email" })

/* @__NO_SIDE_EFFECTS__ */
export const email: typeof Public.email = (...args: ReadonlyArray<unknown>) =>
  callWith({ draw: drawEmail, words: emailWords }, args)
