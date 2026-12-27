// An app that writes declarations exports its base: every type in it needs a name.
import { OmegaForm } from "@omega-effect/form"

const code = OmegaForm.renderer<string>((h, f) => f.wrap(f.control(h.input).value(f.value ?? "")))

export const form = OmegaForm.init({ inputs: { code } })
export const adminForm = form.extend({ classes: { label: "wide" } })
