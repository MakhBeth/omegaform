/** Everything a form can say, in English. */
import { againTexts, every } from "../core/form/all.ts"
import { make, type Messages, orElse } from "./dictionary.ts"
import { english as ofText } from "./messages.ts"

/**
 * Everything any input says, in English: for a draft without a form, and to translate from. A form needs only
 * `english`.
 *
 * @category languages
 */
export const everything: Messages = /* @__PURE__ */ every.reduce(
  (all, { texts }) => orElse(all, make(texts)),
  orElse(ofText, make(againTexts))
)
