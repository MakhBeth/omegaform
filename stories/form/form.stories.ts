import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "./form.css"
import { press } from "../press.ts"
import * as clear from "./clear.ts"
import * as leaving from "./leaving.ts"
import * as ready from "./ready.ts"
import * as refused from "./refused.ts"
import * as saved from "./saved.ts"
import * as saving from "./saving.ts"
import * as submitOutside from "./submit-outside.ts"
import * as withErrors from "./with-errors.ts"
import * as writeFromOutside from "./write-from-outside.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Form", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string, button?: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: { code: files[file]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" },
      story: { autoplay: button !== undefined }
    }
  },
  play: async ({ canvasElement }) => {
    if (button !== undefined) await press(canvasElement, button)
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

export const SubmitOutside = withCode(
  caseStory(Case.make(submitOutside.ArticlePage, { story: {} }).story),
  "./submit-outside.ts"
)

export const Saved = withCode(
  caseStory(Case.make(saved.ProfilePage, { story: { layer: saved.SaveProfile.layer } }).story),
  "./saved.ts"
)

export const WriteFromOutside = withCode(
  caseStory(Case.make(writeFromOutside.AddressPage, { story: { layer: writeFromOutside.FindCity.layer } }).story),
  "./write-from-outside.ts"
)

export const Leaving = withCode(
  caseStory(Case.make(leaving.ProfilePage, { story: { layer: leaving.SaveProfile.layer } }).story),
  "./leaving.ts"
)
