import { OmegaForm } from "../../src/index.ts"
import { switchInput } from "./switch-input.ts"

// Replaces the built-in `boolean` renderer in every form made here; every other built-in stays intact.
export const form = OmegaForm.extend({
  inputs: { boolean: switchInput }
})
