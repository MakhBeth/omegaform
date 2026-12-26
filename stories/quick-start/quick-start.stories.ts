import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import { SignupPage } from "./signup.ts"

const meta: Meta = { title: "OmegaForm/Quick start", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./signup.ts", { query: "?raw", import: "default", eager: true })

const story = caseStory(Case.make(SignupPage, { story: {} }).story)

export const Signup: StoryObj = {
  ...story,
  parameters: {
    ...story.parameters,
    docs: { source: { code: files["./signup.ts"]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" } }
  }
}
