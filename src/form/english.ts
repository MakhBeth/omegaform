/** Everything a form can say, in English. */
import { againTexts, every } from "../core/form/all.ts"
import { mergeTrans, resolveTrans, type Trans } from "../core/trans.ts"
import { make, type Messages } from "./dictionary.ts"
import { english as ofText } from "./messages.ts"

/**
 * Everything any input says, in English: for a draft without a form, and to translate from. A form needs only
 * `english`.
 *
 * @category languages
 */
export const everything: Messages = /* @__PURE__ */ make(
  [againTexts, ...every.map(({ texts }) => texts)].reduce<Trans>(
    (all, texts) => mergeTrans(all, resolveTrans(texts)),
    ofText["~OmegaForm/Messages"]
  )
)
