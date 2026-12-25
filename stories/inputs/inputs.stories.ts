import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import * as choices from "./choices.ts"
import * as datesAndTimes from "./dates-and-times.ts"
import * as hintsAndTips from "./hints-and-tips.ts"
import * as numbers from "./numbers.ts"
import * as stepButtons from "./step-buttons.ts"
import * as textTypes from "./text-types.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Inputs", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

const sourceOf = (file: string) => files[file]?.replace("../../src/index.ts", "@omega-effect/form")

// The Code panel shows the whole file of the story.
const withCode = (story: StoryObj, file: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: {
        code: sourceOf(file),
        language: "ts"
      }
    }
  }
})

export const TextTypes = withCode(
  caseStory(Case.make(textTypes.ProfilePage, { story: {} }).story),
  "./text-types.ts"
)

export const Numbers = withCode(
  caseStory(Case.make(numbers.NumbersPage, { story: {} }).story),
  "./numbers.ts"
)

export const StepButtons = withCode(
  caseStory(Case.make(stepButtons.StepsPage, { story: {} }).story),
  "./step-buttons.ts"
)

export const Choices = withCode(
  caseStory(Case.make(choices.ChoicesPage, { story: {} }).story),
  "./choices.ts"
)

export const DatesAndTimes = withCode(
  caseStory(Case.make(datesAndTimes.DatesPage, { story: {} }).story),
  "./dates-and-times.ts"
)

export const HintsAndTips = withCode(
  caseStory(Case.make(hintsAndTips.AccountPage, { story: {} }).story),
  "./hints-and-tips.ts"
)
