// Lets a bundler leave out the top-level values an app doesn't use. A mark before a call doesn't cover the reads in its
// arguments, such as `Schema.String`. Inside a marked function it does. Only inserts text: the rest stays as `tsc` wrote it.
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseAst } from "vite"

const dir = "dist/package"

type Statement = ReturnType<typeof parseAst>["body"][number]

interface Range {
  readonly start: number
  readonly end: number
}

const isCall = (node: { readonly type: string } | null | undefined) => node?.type === "CallExpression" || node?.type === "NewExpression"

const valuesIn = (statement: Statement): ReadonlyArray<Range> => {
  const node = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement
  if (node?.type === "VariableDeclaration") return node.declarations.flatMap(({ init }) => init && isCall(init) ? [init] : [])
  return node?.type === "ClassDeclaration" && node.superClass && isCall(node.superClass) ? [node.superClass] : []
}

/** `code` with a mark on each top-level value. */
export const markPure = (code: string): string =>
  // From the last one, so that the positions of the others still hold.
  parseAst(code).body.flatMap(valuesIn).reduceRight(
    (text, { end, start }) =>
      `${text.slice(0, start)}/* @__PURE__ */ (() => ${text.slice(start, end)})()${text.slice(end)}`,
    code
  )

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    if (!name.endsWith(".js")) continue
    const path = join(dir, name)
    writeFileSync(path, markPure(readFileSync(path, "utf8")))
  }
}
