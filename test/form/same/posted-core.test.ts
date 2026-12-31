import { begin } from "../../../src/core/form/model.ts"
import { keysOf } from "../../../src/core/form/rows.ts"
import { withoutUnfilledRows } from "../../../src/form/blank.ts"
import * as Form from "../../../src/form/form.ts"
import { read, withPosts } from "../../../src/form/posted.ts"
import { withSecrets } from "../../../src/form/secrets.ts"
import { tests } from "../../core/posted.suite.ts"

tests({
  read: ({ omitUnfilledRows, schema }, data, options) => {
    const form = withPosts(withSecrets(Form.fromSpec(Form.make("Example", schema).form)))
    const all = omitUnfilledRows === undefined ? form : withoutUnfilledRows(form, omitUnfilledRows)
    return read(all as never, data, options)
  },
  draftIn: ({ state }) => state.draft,
  keysIn: ({ state: { draft } }) =>
    Object.fromEntries(
      Object.entries(draft as {}).flatMap(([name, held]) =>
        Array.isArray(held) ? [[name, keysOf(begin(draft), name).keys]] : []
      )
    ),
  issuesIn: ({ state }) => state.errors
})
