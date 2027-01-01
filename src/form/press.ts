/** Leaves the field before a submit: for a control that has something to say then, and for a save, which locks it. */
import { Command } from "effect/ui"
import { ask, type Spec, type Step, SubmitButton, submitNow, withElement } from "./form.ts"

// As after any click, without a ring around it.
const FocusPressed = withElement(
  "OmegaForm.focusPressed",
  SubmitButton,
  (button) => button.focus({ focusVisible: false })
)

/** From a press on the button to the submit it leads to. Enter in a field clicks the button too, without a pointer. */
const pressed: Step<undefined> = (model) => ({ model: { ...model, at: { ...model.at, pressed: { "": true } } } })

/** An autocomplete picks an option that was typed in full once people leave it. */
export const leavingFirst = (form: Spec): Spec => ({
  ...form,
  onPress: ({ pointerType }) => pointerType === "" ? undefined : ask(pressed, undefined),
  submit: (model, value, now, props) => {
    const { pressed: isPressed, ...at } = model.at
    if (isPressed === undefined) return form.submit(model, value, now, props)
    return { model: { ...model, at }, run: [FocusPressed.make().pipe(Command.map(() => ask(submitNow, undefined)))] }
  }
})
