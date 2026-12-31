/**
 * A question before people lose what they changed: when they follow a link, close the tab or close a dialog.
 *
 * `make` is a component around the pages, with your question. `withQuestion` makes a form tell it about its changes.
 *
 * **Example** (A form that asks)
 *
 * ```ts
 * const ProfileForm = Form.make("ProfileForm", Profile).pipe(
 *   Form.withMessages(Messages.english),
 *   Leaving.withQuestion
 * )
 *
 * // In the layout of the app.
 * Leaving.make(h, {
 *   view: ({ asking, discard, question, stay }) =>
 *     h.div(
 *       drawPage(h, route),
 *       asking
 *         ? question(h.div.attr("role", "alert")).children(
 *           h.p("Your changes aren't saved"),
 *           stay(h.button).children("Keep editing"),
 *           discard(h.button).children("Discard changes")
 *         )
 *         : null
 *     )
 * })
 * ```
 */
export { Leaving as make, type LeavingParts as Parts } from "./form/leaving.ts"
export { withQuestion } from "./form/question.ts"
export type { LeavingProps as Props } from "./form/types.ts"
