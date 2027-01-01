import type { Rule } from "@oxlint/plugins"
import { isUndefined } from "../ast.ts"
import { attributeOf } from "../form.ts"

// `undefined` takes away what OmegaForm sets. It never sets `form` and `required`, so there it does nothing.
const owned = [
  { name: "type", messageId: "type", isSet: true },
  { name: "form", messageId: "form", isSet: false },
  { name: "required", messageId: "required", isSet: false },
  { name: "disabled", messageId: "disabled", isSet: true },
  { name: "aria-required", messageId: "ariaRequired", isSet: true },
  { name: "aria-invalid", messageId: "ariaInvalid", isSet: true }
]

export const ownedAttrs: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      type: "`type` changes the control, not how OmegaForm reads it. Choose another input, such as `Input.email`, or another `kind`.",
      form: "`form` ties the control to another form, so Enter no longer submits this one. Remove it.",
      required:
        "`required` makes some screen readers call an empty field invalid before any submit. Use the `required` option of the input.",
      disabled:
        "OmegaForm sets `disabled` while it saves, and this overrides it. Remove it. For a value people can't change, show text instead of a field.",
      ariaRequired: "OmegaForm sets `aria-required` from the schema. Use the `required` option of the input.",
      ariaInvalid: "OmegaForm sets `aria-invalid` with the error, and moves the focus by it. Remove it."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) =>
      owned.forEach(({ isSet, messageId, name }) => {
        const value = attributeOf(call, name)
        if (value !== undefined && (isSet || !isUndefined(value))) report({ node: value, messageId })
      })
  })
}
