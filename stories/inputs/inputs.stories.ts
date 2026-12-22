import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../form/form.css"
import * as customRenderer from "./custom-renderer.ts"
import * as customWrapper from "./custom-wrapper.ts"
import * as textTypes from "./text-types.ts"

const meta: Meta = { title: "OmegaForm/Inputs" }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: { source: { code: files[file]?.replace("../../src/index.ts", "omegaform"), language: "ts" } }
  }
})

export const TextTypes = withCode(
  caseStory(Case.make(textTypes.ProfilePage, { story: {} }).story),
  "./text-types.ts"
)

export const CustomRenderer = withCode(
  caseStory(Case.make(customRenderer.ReviewPage, { story: {} }).story),
  "./custom-renderer.ts"
)

export const CustomWrapper = withCode(
  caseStory(Case.make(customWrapper.AddressPage, { story: {} }).story),
  "./custom-wrapper.ts"
)
