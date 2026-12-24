import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import { userEvent, within } from "storybook/test"
import "../../src/ui/omega.css"
import "./form.css"
import * as clear from "./clear.ts"
import * as customSummary from "./custom-summary.ts"
import * as customTheme from "./custom-theme.ts"
import * as ready from "./ready.ts"
import * as refused from "./refused.ts"
import * as saving from "./saving.ts"
import * as withErrors from "./with-errors.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Form", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string, press?: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: { code: files[file]?.replace("../../src/index.ts", "omegaform"), language: "ts" },
      story: { autoplay: press !== undefined }
    }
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

export const Clear = withCode(
  caseStory(Case.make(clear.TicketPage, { story: {} }).story),
  "./clear.ts"
)

export const CustomSummary = withCode(
  caseStory(Case.make(customSummary.ContactPage, { story: {} }).story),
  "./custom-summary.ts",
  "Send"
)

export const CustomTheme = withCode(
  caseStory(Case.make(customTheme.SignupPage, { story: {} }).story),
  "./custom-theme.ts",
  "Sign up"
)
