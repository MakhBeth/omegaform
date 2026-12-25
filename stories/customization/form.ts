import { OmegaForm } from "../../src/index.ts"
import { switchInput } from "./switch-input.ts"

// Call `init` once for the whole app, then import `form` wherever you define a form.
export const form = OmegaForm.init({
  inputs: { switch: switchInput }
})
