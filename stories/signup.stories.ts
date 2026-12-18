import { caseStory, type Meta } from "@makhbeth/storybook-effect-ui"
import { userEvent, within } from "storybook/test"
import { ItalianCases, SignupCases } from "./signup.cases.ts"
import "./signup.css"

const meta: Meta = { title: "OmegaForm/Form" }

export default meta

interface Played {
  readonly canvasElement: HTMLElement
}

/** Fills in the address as a person would, and presses Enter. */
const signUp = async ({ canvasElement }: Played) => {
  await userEvent.type(within(canvasElement).getByRole("textbox", { name: "Email" }), "ada@example.com{Enter}")
}

/** Ready to fill in. The server takes a second, then accepts. */
export const Ready = caseStory(SignupCases.accepted)

/** Submitted too early: each field says what is wrong, the summary lists it all, and the first one has the focus. */
export const WithErrors = {
  ...caseStory(SignupCases.accepted),
  play: async ({ canvasElement }: Played) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Sign up" }))
  }
}

/** While it saves the fields are disabled. The button is loading, not disabled, and holds the focus. */
export const Saving = { ...caseStory(SignupCases.saving), play: signUp }

/** The server said no: a general error, and one on the field it is about, which gets the focus. */
export const Refused = { ...caseStory(SignupCases.refused), play: signUp }

/** Labels and messages through `trans`. */
export const Translated = {
  ...caseStory(ItalianCases.accepted),
  play: async ({ canvasElement }: Played) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Iscriviti" }))
  }
}
