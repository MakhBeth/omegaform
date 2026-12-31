/** Everything a form can say, in English: for a draft without a form, and to translate from. */
import { againTexts, every } from "../core/form/all.ts"
import { type Messages, orElse } from "../Messages.ts"
import { english as ofText, make } from "./messages.ts"

export const everything: Messages = /* @__PURE__ */ every.reduce(
  (all, { texts }) => orElse(all, make(texts)),
  orElse(ofText, make(againTexts))
)
