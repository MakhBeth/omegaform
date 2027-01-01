/**
 * What an input can't draw: the parts of a text field for markup of your own, and the branch a union is on. Prefer
 * `Input`, which also draws the label, the hint and the error, and which a summary of errors can link to.
 *
 * Both take the form in its view, and can be called in the three ways of an input.
 */
export { make, tag } from "./form/field.ts"
export type { FieldPart } from "./form/types.ts"
