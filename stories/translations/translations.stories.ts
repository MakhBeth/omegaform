import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import { userEvent, within } from "storybook/test"
import "../../src/ui/omega.css"
import "../form/form.css"
import * as customCopy from "./custom-copy.ts"
import * as externalI18n from "./external-i18n.ts"
import * as liveSwitch from "./live-switch.ts"
import * as translated from "./translated.ts"
import "./translations.css"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Translations", tags: ["!dev"] }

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

export const CustomCopy = withCode(
  caseStory(Case.make(customCopy.SignupPage, { story: {} }).story),
  "./custom-copy.ts",
  "Sign up"
)

export const Translated = withCode(
  caseStory(Case.make(translated.SignupPage, { story: {} }).story),
  "./translated.ts",
  "Iscriviti"
)

export const LiveSwitch = withCode(
  caseStory(Case.make(liveSwitch.SignupPage, { story: {} }).story),
  "./live-switch.ts",
  "Iscriviti"
)

export const ExternalI18n = withCode(
  caseStory(Case.make(externalI18n.SignupPage, { story: { layer: externalI18n.SaveSignup.layer } }).story),
  "./external-i18n.ts",
  "Iscriviti"
)
