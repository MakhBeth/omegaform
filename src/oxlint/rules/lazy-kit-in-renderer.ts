import type { Rule } from "@oxlint/plugins"
import { callsIn, descendants, memberKey, type Node, programOf } from "../ast.ts"
import { isRenderer } from "../modules.ts"
import { inBackticks } from "../uses.ts"

/** Each adds 10 kB or more, gzipped, to a page with a form. The others, such as `Switch`, are too small to split. */
const heavy = [
  "AlertDialog",
  "Autocomplete",
  "Calendar",
  "Combobox",
  "ContextMenu",
  "DatePicker",
  "Dialog",
  "Drawer",
  "Menu",
  "NavigationMenu",
  "NumberField",
  "OTPField",
  "Popover",
  "PreviewCard",
  "RangeCalendar",
  "Select",
  "Tooltip"
]

export const lazyKitInRenderer: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      eager:
        "{{names}} from `effect/ui/kit` is large, and everyone downloads it with the page. Move the component that uses it to its own file and load it with `Component.lazy` and a `fallback`."
    }
  },
  create: ({ report }) => ({
    ImportDeclaration: (node) => {
      if (node.source.value !== "effect/ui/kit" || node.importKind === "type") return
      const program = programOf(node)
      if (!callsIn(program).some(isRenderer)) return
      const names = node.specifiers.flatMap((specifier) => {
        if (specifier.type !== "ImportSpecifier") return membersOf(program, specifier.local.name)
        return specifier.importKind !== "type" && specifier.imported.type === "Identifier" ? [specifier.imported.name] : []
      })
      const found = heavy.filter((name) => names.includes(name))
      if (found.length > 0) report({ node, messageId: "eager", data: { names: inBackticks(found).join(", ") } })
    }
  })
}

/** What is read from `import * as Kit`. */
const membersOf = (program: Node, local: string): ReadonlyArray<string> =>
  descendants(program).flatMap((node) => node.type === "Identifier" && node.name === local ? memberKey(node) ?? [] : [])
