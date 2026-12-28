import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import * as arrays from "./arrays.ts"
import * as unfilled from "./unfilled.ts"
import * as unions from "./unions.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Rows and branches", tags: ["!dev"] }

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

export const Team = withCode(caseStory(Case.make(arrays.TeamPage, { story: {} }).story), "./arrays.ts")

export const Links = withCode(caseStory(Case.make(arrays.ProfilePage, { story: {} }).story), "./arrays.ts")

export const Unfilled = withCode(caseStory(Case.make(unfilled.UnfilledPage, { story: {} }).story), "./unfilled.ts")

export const Pet = withCode(caseStory(Case.make(unions.OwnerPage, { story: {} }).story), "./unions.ts")

export const Delivery = withCode(caseStory(Case.make(unions.DeliveryPage, { story: {} }).story), "./unions.ts")

export const Payment = withCode(caseStory(Case.make(unions.PaymentPage, { story: {} }).story), "./unions.ts")
