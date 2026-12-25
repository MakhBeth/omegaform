import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import * as backoffice from "./backoffice.ts"
import * as options from "./options.ts"

const meta: Meta = { title: "OmegaForm/AutoGen", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

const withCode = (story: StoryObj, file: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: { source: { code: files[file]?.replace("../../src/index.ts", "@omega-effect/form"), language: "ts" } }
  }
})

export const Backoffice = withCode(caseStory(Case.make(backoffice.SupplierPage, { story: {} }).story), "./backoffice.ts")

export const Drawn = withCode(caseStory(Case.make(options.DrawnPage, { story: {} }).story), "./options.ts")

export const Pick = withCode(caseStory(Case.make(options.PickPage, { story: {} }).story), "./options.ts")

export const Omit = withCode(caseStory(Case.make(options.OmitPage, { story: {} }).story), "./options.ts")

export const Order = withCode(caseStory(Case.make(options.OrderPage, { story: {} }).story), "./options.ts")

export const LabelMap = withCode(caseStory(Case.make(options.LabelMapPage, { story: {} }).story), "./options.ts")

export const Draw = withCode(caseStory(Case.make(options.DrawPage, { story: {} }).story), "./options.ts")

export const Optional = withCode(caseStory(Case.make(options.OptionalPage, { story: {} }).story), "./options.ts")

export const LeftOut = withCode(caseStory(Case.make(options.LeftOutPage, { story: {} }).story), "./options.ts")

export const Recursion = withCode(caseStory(Case.make(options.RecursionPage, { story: {} }).story), "./options.ts")

export const Columns = withCode(caseStory(Case.make(options.ColumnsPage, { story: {} }).story), "./options.ts")
