// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

export const right: OmegaForm.Classes = { label: "a", "number-input": "b", option: undefined }

OmegaForm.init({ classes: right })
OmegaForm.init({ classes: right, inputs: { rating } })
// @ts-expect-error no such key
OmegaForm.init({ classes: { labels: "a" } })
// @ts-expect-error no such key
OmegaForm.init({ classes: { labels: "a" }, inputs: { rating } })
