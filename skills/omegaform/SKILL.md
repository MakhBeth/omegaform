---
name: omegaform
description: Use when writing, changing or reviewing a form built with @omega-effect/form (OmegaForm) on Effect UI, including saving, server errors, multi-step forms, file uploads and translations.
---

# OmegaForm

What neither TypeScript nor oxlint tells you. For the rest, follow the types and run both.

- **Saving** goes in `save`, not in the page. It always ends, in a success or a `Rejected`: every request has a timeout.
- **Success message:** in a `role="status"` that is on the page also when empty, cleared at each submit. The form stays, or the focus is lost.
- **Another record or version:** change `key` on `Form`. A new `initial` alone does nothing.
- **People who can't edit** see the values as text, not a disabled form.
- **No reset or clear button:** people rarely need it, and pressing it by mistake loses what they wrote. It is fine with a very good reason, such as "Start a new ticket" on a form that opens as a copy of another ticket.
- **Yes or no:** something to turn on is a `Schema.Boolean`, a checkbox. A question is `Schema.Literals([true, false])`: a checkbox left alone would answer "No". Never a toggle switch.
- **Steps:** one `make` for each, without `save`. The page keeps the answers and gives them back as `initial`, encoded. The last step is always a review: a form on the whole schema, with `save` and no `Input`, that shows every answer as text (secrets masked) with a button to edit each step.
- **Files:** no `accept`, which hides files without saying why. Check type and size in the schema, with a message that says how to fix them, and write the limits in `hint`.
- **Languages:** if the language changes while the page is open, pass `trans` in the `props` of `Form`, not in `init`. The keys of the labels have no row numbers: `people.0.city` is `<namespace>.fields.people.city`.
