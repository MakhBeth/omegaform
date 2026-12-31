import { issuesFor } from "../../src/core/check.ts"
import { clear, write } from "../../src/core/draft.ts"
import { tests } from "./empty.suite.ts"

tests({ clear, issuesFor, write })
