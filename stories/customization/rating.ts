import { OmegaForm } from "../../src/index.ts"
import { Stars } from "./stars.ts"

export const rating = OmegaForm.renderer<number>((h, f) =>
  f.wrap(
    Stars(h, {
      props: { value: f.value ?? 0, attrs: f.attrs, labelId: f.labelId },
      onEmit: { Rated: ({ value }) => f.change(value) }
    })
  )
)
