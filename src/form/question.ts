/** The question before people leave with changes: what a form tells the `Leaving` above it. */
import { Equal, Schema } from "effect"
import { ask, fromSpec, type Spec, type Step } from "./form.ts"
import { toStart } from "./reset.ts"
import type { FormProps, WithProps } from "./types.ts"

interface Props {
  readonly askBeforeLeaving?: boolean
}

/** A form with nothing to lose, such as a search, takes `askBeforeLeaving: false`. */
const asks = ({ askBeforeLeaving = true }: Props) => askBeforeLeaving

const discard: Step<undefined> = (model, _, form, props = {}) =>
  asks(props) ? toStart(model, undefined, form) : { model }

/** For a form inside a `Leaving`: it asks before people lose what they changed. */
export const withQuestion = <F extends { readonly form: Spec }>(
  { form }: F
): WithProps<F, Pick<FormProps<never>, "askBeforeLeaving">> =>
  // SAFETY: the form only takes one more prop, which its types have.
  fromSpec({
    ...form,
    props: { ...form.props, askBeforeLeaving: Schema.optional(Schema.Boolean) },
    leaving: {
      report: ({ at, baseline, busy, draft }, props: Props, id) => ({
        form: id("form"),
        dirty: asks(props) && !Equal.equals(draft, baseline),
        saving: asks(props) && busy,
        // A save that was refused leaves this, also without a reason.
        refused: asks(props) && at["refused"] !== undefined
      }),
      onChange: () => ask(discard, undefined)
    }
  }) as never
