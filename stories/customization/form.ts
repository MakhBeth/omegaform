import { OmegaForm } from "../../src/index.ts"
import { switchInput } from "./switch-input.ts"

// Define `form` once for the whole app, then import it wherever you define a form.
export const form = OmegaForm.extend({
  inputs: { switch: switchInput }
})
