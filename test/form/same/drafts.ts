import type { SchemaAST as AST } from "effect"
import { writeBranch } from "../../../src/core/form/branch.ts"
import { start, write as writeValue } from "../../../src/core/form/draft.ts"
import { segments } from "../../../src/core/path.ts"

// What the tests take from today's core to make and read drafts.
export * from "../../../src/core/draft.ts"

interface Part {
  readonly ast: AST.AST
}

export const initDraft = ({ ast }: Part, initial?: unknown) => start(ast, initial)
export const write = ({ ast }: Part, draft: unknown, path: string, value: unknown) =>
  (segments(path).at(-1) === "_tag" ? writeBranch : writeValue)(ast, draft, path, value)
export const clear = (root: Part, draft: unknown, path: string) => write(root, draft, path, undefined)
