// Lets a bundler leave out the top-level values an app doesn't use. A mark before a call doesn't cover the reads in its
// arguments, such as `Schema.String`. Inside a marked function it does. Only inserts text: the rest stays as `tsc` wrote it.
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseAst } from "vite"

const dir = "dist/package"

const isCall = (node) => node?.type === "CallExpression" || node?.type === "NewExpression"

const valuesIn = (statement) => {
  const node = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement
  if (node?.type === "VariableDeclaration") return node.declarations.map(({ init }) => init).filter(isCall)
  return node?.type === "ClassDeclaration" && isCall(node.superClass) ? [node.superClass] : []
}

for (const name of readdirSync(dir, { recursive: true })) {
  if (!name.endsWith(".js")) continue
  const path = join(dir, name)
  const code = readFileSync(path, "utf8")
  const values = parseAst(code).body.flatMap(valuesIn)
  // From the last one, so that the positions of the others still hold.
  const marked = values.reduceRight(
    (text, { end, start }) =>
      `${text.slice(0, start)}/* @__PURE__ */ (() => ${text.slice(start, end)})()${text.slice(end)}`,
    code
  )
  writeFileSync(path, marked)
}
