import { issuesFor } from "../../src/core/check.ts"
import { initDraft, write } from "../../src/core/draft.ts"
import { validatorFor } from "../../src/core/messages.ts"
import { tests } from "./check.suite.ts"

tests({ initDraft, issuesFor, validatorFor, write })
