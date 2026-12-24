import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import * as calendar from "./calendar.ts"
import * as choices from "./choices.ts"
import * as customRenderer from "./custom-renderer.ts"
import * as customWrapper from "./custom-wrapper.ts"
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

// The Code panel shows the whole file of the story, then the ones it imports, each under its name.
const withCode = (story: StoryObj, file: string, ...imported: ReadonlyArray<string>): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: {
        code: imported.length === 0
          ? sourceOf(file)
          : [file, ...imported].map((name) => `// ${name.slice(2)}\n${sourceOf(name)}`).join("\n\n"),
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

export const Calendar = withCode(
  caseStory(Case.make(calendar.AppointmentPage, { story: {} }).story),
  "./calendar.ts",
  "./calendar-input.ts"
)

export const HintsAndTips = withCode(
  caseStory(Case.make(hintsAndTips.AccountPage, { story: {} }).story),
  "./hints-and-tips.ts"
)

export const CustomRenderer = withCode(
  caseStory(Case.make(customRenderer.ReviewPage, { story: {} }).story),
  "./custom-renderer.ts",
  "./rating.ts"
)

export const CustomWrapper = withCode(
  caseStory(Case.make(customWrapper.AddressPage, { story: {} }).story),
  "./custom-wrapper.ts"
)
