import * as Form from "./forms.ts"
import * as Input from "./inputs.ts"
import { tests } from "../../modules/input.suite.ts"

// The helpers a draw gets are the small form's own until the public `Input` runs on it.
tests({ Form, Input: Input as never })
