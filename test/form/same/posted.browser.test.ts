import type { Posted } from "../../../src/form/posted.ts"
import { tests } from "../../ui/posted.browser.suite.ts"
import { OmegaForm } from "./omega.ts"

// The stand-in has the types of today's form.
const small = (state: unknown) => state as Posted

tests({
  OmegaForm,
  draftIn: (state) => small(state).draft,
  shownIn: (state) => small(state).errors.map(({ path }) => path)
})
