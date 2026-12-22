import type { Choice } from "../../core/options.ts"
import { isLocked } from "../field.ts"
import { renderer } from "../renderer.ts"

/** Native radios: the browser gives them one Tab stop, the arrow keys and the disabled state of the fieldset. */
export const radioInput = renderer<Choice>((h, f) =>
  f.wrap(
    f.control(h.fieldset.attrs({ role: "radiogroup", tabindex: "-1", "aria-labelledby": f.labelId }))
      .disabled(isLocked(f.attrs))
      .children(
        f.options.map(({ key, label, value }) =>
          h.label.key(key).children(
            h.input
              // The id keeps apart two forms with the same field.
              .attrs({ type: "radio", name: `${f.id}-choice`, value: key })
              .checked(value === f.value)
              .on("change", f.change(value))
              .on("blur", f.blur()),
            label
          )
        )
      )
  )
)
