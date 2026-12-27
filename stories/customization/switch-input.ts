import { Switch } from "effect/ui/kit"
import { OmegaForm } from "../../src/index.ts"
import "./switch.css"

export const switchInput = OmegaForm.renderer<boolean>((h, f) =>
  f.wrap(
    Switch(h, {
      props: {
        checked: f.value === true,
        // Adds the hidden input that a post without JavaScript sends.
        name: f.attrs.name,
        disabled: f.attrs.disabled !== undefined,
        readOnly: f.attrs.readonly !== undefined
      },
      onToggle: ({ checked }) => f.change(checked),
      view: (parts) =>
        parts.root(f.control(h.button.key("control").class("omega-switch")))
          .attr("aria-labelledby", f.labelId)
          .on("blur", f.blur())
          .children(parts.thumb(h.span.class("omega-switch-thumb")))
    }),
    { labelBeside: true }
  )
)
