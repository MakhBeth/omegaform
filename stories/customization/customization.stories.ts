import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import { press } from "../press.ts"
import * as customKind from "./custom-kind.ts"
import * as customUi from "./custom-ui.ts"
import * as effectUi from "./effect-ui.ts"
import * as overrideKind from "./override-kind.ts"
import * as summary from "./summary.ts"
import * as wrapper from "./wrapper.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Customization", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

const sourceOf = (file: string) => files[file]?.replace("../../src/index.ts", "@omega-effect/form")

// The Code panel shows the whole file of the story, then the ones it imports, each under its name.
const withCode = (
  story: StoryObj,
  file: string,
  { button, imported = [] }: {
    readonly button?: string
    readonly imported?: ReadonlyArray<string>
  } = {}
): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: {
        code: imported.length === 0
          ? sourceOf(file)
          : [file, ...imported].map((name) => `// ${name.slice(2)}\n${sourceOf(name)}`).join("\n\n"),
        language: "ts"
      },
      story: { autoplay: button !== undefined }
    }
  },
  play: async ({ canvasElement }) => {
    if (button !== undefined) await press(canvasElement, button)
  }
})

export const CustomUi = withCode(
  caseStory(Case.make(customUi.ReviewPage, { story: {} }).story),
  "./custom-ui.ts",
  { imported: ["./rating.ts", "./stars.ts"] }
)

export const EffectUi = withCode(
  caseStory(Case.make(effectUi.AppointmentPage, { story: {} }).story),
  "./effect-ui.ts",
  { imported: ["./calendar-input.ts", "./calendar-month.ts"] }
)

export const Wrapper = withCode(
  caseStory(Case.make(wrapper.AddressPage, { story: {} }).story),
  "./wrapper.ts"
)

export const Summary = withCode(
  caseStory(Case.make(summary.ContactPage, { story: {} }).story),
  "./summary.ts",
  { button: "Send" }
)

export const CustomKind = withCode(
  caseStory(Case.make(customKind.PreferencesPage, { story: {} }).story),
  "./custom-kind.ts",
  { imported: ["./form.ts", "./switch-input.ts"] }
)

export const OverrideKind = withCode(
  caseStory(Case.make(overrideKind.NotificationsPage, { story: {} }).story),
  "./override-kind.ts",
  { imported: ["./override-form.ts", "./switch-input.ts"] }
)
