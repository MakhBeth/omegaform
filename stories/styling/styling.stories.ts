import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import { press } from "../press.ts"
import * as classes from "./classes.ts"
import * as customTheme from "./custom-theme.ts"
import * as textarea from "./textarea.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Styling", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

const customThemeStory = caseStory(Case.make(customTheme.SignupPage, { story: {} }).story)

export const CustomTheme: StoryObj = {
  ...customThemeStory,
  parameters: {
    ...customThemeStory.parameters,
    docs: {
      source: { code: files["./custom-theme.ts"]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" },
      story: { autoplay: true }
    }
  },
  play: ({ canvasElement }) => press(canvasElement, "Sign up")
}

const classesStory = caseStory(Case.make(classes.ClassesPage, { story: {} }).story)

export const Classes: StoryObj = {
  ...classesStory,
  parameters: {
    ...classesStory.parameters,
    docs: {
      source: { code: files["./classes.ts"]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" }
    }
  }
}

const textareaStory = caseStory(Case.make(textarea.ContactPage, { story: {} }).story)

export const Textarea: StoryObj = {
  ...textareaStory,
  parameters: {
    ...textareaStory.parameters,
    docs: {
      source: { code: files["./textarea.ts"]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" }
    }
  }
}
