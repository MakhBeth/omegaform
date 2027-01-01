/**
 * Lists people add rows to and take rows from, and structs that can be missing. Both take the form in its view, since
 * only there are its rows. They can be called in the three ways of an input.
 *
 * Also put `Feedback.status` in such a form, so that screen readers say when a row is gone.
 */
export { make } from "./form/rows.ts"
export { optional } from "./form/section.ts"
export type { ListParts, RowPart, SectionParts } from "./form/types.ts"
