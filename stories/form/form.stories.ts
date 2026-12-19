import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import { userEvent, within } from "storybook/test"
import "./form.css"
import * as ready from "./ready.ts"
import * as refused from "./refused.ts"
import * as saving from "./saving.ts"
import * as translated from "./translated.ts"
import * as withErrors from "./with-errors.ts"

const meta: Meta = { title: "OmegaForm/Form", parameters: { effect: { actions: "all" } } }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string, press?: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: { source: { code: files[file]?.replace("../../src/index.ts", "omegaform"), language: "ts" } }
  },
  play: async ({ canvasElement }) => {
    if (press !== undefined) await userEvent.click(within(canvasElement).getByRole("button", { name: press }))
  }
})

export const Ready = withCode(
  caseStory(Case.make(ready.SignupPage, { story: { layer: ready.SaveSignup.layer } }).story),
  "./ready.ts"
)

export const WithErrors = withCode(
  caseStory(Case.make(withErrors.SignupPage, { story: {} }).story),
  "./with-errors.ts",
  "Sign up"
)

export const Saving = withCode(
  caseStory(Case.make(saving.SignupPage, { story: { layer: saving.SaveSignup.layer } }).story),
  "./saving.ts",
  "Sign up"
)

export const Refused = withCode(
  caseStory(Case.make(refused.SignupPage, { story: { layer: refused.SaveSignup.layer } }).story),
  "./refused.ts",
  "Sign up"
)

export const Translated = withCode(
  caseStory(Case.make(translated.SignupPage, { story: {} }).story),
  "./translated.ts",
  "Iscriviti"
)
