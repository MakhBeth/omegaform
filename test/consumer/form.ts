// An app that writes declarations exports its base and its forms: every type in them needs a name.
import { OmegaForm } from "@omega-effect/form"
import { Schema } from "effect"
import { Command } from "effect/ui"

const code = OmegaForm.renderer<string>((h, f) => f.wrap(f.control(h.input).value(f.value ?? "")))

export const form = OmegaForm.init({ inputs: { code } })
export const adminForm = form.extend({ classes: { label: "wide" } })

const Order = Schema.Struct({ code: Schema.String, rows: Schema.Array(Schema.Struct({ count: Schema.Number })) })
export class SaveOrder extends Command.Service<SaveOrder>()("SaveOrder", {
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {}

export const OrderForm = adminForm.make("OrderForm", Order)
export const SavedForm = OmegaForm.make("SavedForm", Order, { save: () => SaveOrder.make() })
