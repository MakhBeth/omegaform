import { read } from "../../src/core/posted.ts"
import { tests } from "./posted.suite.ts"

tests({
  read: ({ omitUnfilledRows, schema }, data, options) => read({ schema, omitUnfilledRows }, data, options),
  draftIn: ({ state }) => state.session.state.draft,
  keysIn: ({ state }) => state.session.state.rowKeys,
  issuesIn: ({ state }) => state.session.shown
})
