import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import "./leaving.css"
import * as leaving from "./leaving.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/QOL", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: { source: { code: files[file]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" } }
  }
})

export const Leaving = withCode(
  caseStory(Case.make(leaving.ProfilePage, { story: { layer: leaving.SaveProfile.layer } }).story),
  "./leaving.ts"
)
