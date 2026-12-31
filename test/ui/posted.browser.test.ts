import { OmegaForm } from "../../src/index.ts"
import { tests } from "./posted.browser.suite.ts"

tests({
  OmegaForm,
  draftIn: ({ session }) => session.state.draft,
  shownIn: ({ session }) => session.shown.map(({ path }) => path)
})
