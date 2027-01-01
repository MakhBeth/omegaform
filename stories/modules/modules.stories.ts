import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "../form/form.css"
import * as signupTogether from "./signup-together.ts"
import * as signup from "./signup.ts"
import * as supplierTogether from "./supplier-together.ts"
import * as supplier from "./supplier.ts"

// The sidebar lists the MDX pages: a story opens from its own link.
const meta: Meta = { title: "OmegaForm/Modules", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true })

const withCode = (story: StoryObj, file: string): StoryObj => ({
  ...story,
  parameters: {
    ...story.parameters,
    docs: {
      source: {
        code: files[file]?.replace("../../src/index.ts", "@omega-effect/form")
          .replaceAll(/"\.\.\/\.\.\/src\/(\w+)\.ts"/g, "\"@omega-effect/form/$1\""),
        language: "ts"
      }
    }
  }
})

export const Small = withCode(caseStory(Case.make(signup.SignupPage, { story: {} }).story), "./signup.ts")

export const SmallTogether = withCode(
  caseStory(Case.make(signupTogether.SignupPage, { story: {} }).story),
  "./signup-together.ts"
)

export const Large = withCode(caseStory(Case.make(supplier.SupplierPage, { story: {} }).story), "./supplier.ts")

export const LargeTogether = withCode(
  caseStory(Case.make(supplierTogether.SupplierPage, { story: {} }).story),
  "./supplier-together.ts"
)
