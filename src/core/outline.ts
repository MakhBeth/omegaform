import { Array as Arr, Match, Order, pipe, Predicate, type SchemaAST as AST } from "effect"
import { canGo } from "./draft.ts"
import type { ArrayNode, Node, StructNode, UnionNode } from "./meta.ts"
import { child, contains, get, nameOf, segments } from "./path.ts"
import { type FormState, rowPath, rows } from "./state.ts"

export interface Selection {
  readonly pick?: ReadonlyArray<string> | undefined
  readonly omit?: ReadonlyArray<string> | undefined
}

export interface OutlineOptions extends Selection {
  readonly order?: ReadonlyArray<string> | undefined
  /** The names with a function in `draw`. */
  readonly drawn: ReadonlySet<string>
  /** Whether one `Input` can draw the node. */
  readonly drawable: (node: Node) => boolean
}

// Every `path` has row keys. Every `name` is `nameOf(path)`.
interface At {
  readonly name: string
  readonly path: string
}

export type Block =
  // One member each: `Match` gives a member with several types to no handler.
  | At & { readonly type: "field" }
  | At & { readonly type: "custom" }
  | At & { readonly type: "undrawn" }
  /** The radio buttons of a union. `path` ends in `_tag`. The fields of its branch follow as blocks of their own. */
  | At & { readonly type: "tag" }
  /** `blocks` are only its own fields. What it holds comes after it, as siblings. */
  | At & { readonly type: "section"; readonly optional: boolean; readonly blocks: ReadonlyArray<Block> }
  /** An optional struct that isn't there. */
  | At & { readonly type: "absent" }
  | At & { readonly type: "list"; readonly rows: ReadonlyArray<OutlineRow> }

export interface OutlineRow {
  readonly path: string
  readonly index: number
  /** The row is a value of its own, such as a link. */
  readonly plain: boolean
  readonly blocks: ReadonlyArray<Block>
}

type Blocks = ReadonlyArray<Block>

/** A node of the schema, where the draft has it. `around` holds the structs it is in. */
interface Place<N extends Node = Node> {
  readonly node: N
  readonly path: string
  readonly around: ReadonlySet<AST.Objects>
}

/** Whether the names in `keys` lead somewhere in `node`, on any branch and through its rows. */
const reaches = (node: Node, keys: ReadonlyArray<string>): boolean => {
  const [key, ...rest] = keys
  if (key === undefined) return true
  return Match.value(node).pipe(
    Match.discriminators("type")({
      struct: ({ fields }) => Object.hasOwn(fields, key) && reaches(fields[key]!, rest),
      union: ({ branches }) => branches.some((branch) => reaches(branch.node, keys)),
      array: (array) => [...array.elements, ...Arr.fromNullishOr(array.rest)].some((row) => reaches(row, keys))
    }),
    Match.orElse(() => false)
  )
}

/** Whether a field stays off the page. */
export const leavesOut = ({ omit = [], pick }: Selection) => (name: string, node: Node): boolean =>
  omit.some((left) => contains(left, name))
  || (pick !== undefined && !pick.some((picked) =>
    contains(picked, name)
    || (contains(name, picked) && reaches(node, segments(picked).slice(segments(name).length)))
  ))

/** Whether the first rows of a list differ from the others, as in a tuple with a rest. */
export const isMixed = (node: Node): boolean =>
  node.type === "array" && node.elements.some(({ ast }) => ast !== node.rest?.ast)

const hasOwnTags = ({ branches }: UnionNode): boolean => {
  const tags = branches.flatMap((branch) => branch.tags)
  return branches.every((branch) => branch.tags.length > 0) && new Set(tags).size === tags.length
}

const objectsIn = (node: Node): ReadonlyArray<AST.Objects> =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      struct: ({ objects }) => [objects],
      union: ({ branches }) => branches.map((branch) => branch.node.objects)
    }),
    Match.orElse(() => [])
  )

/** The blocks a form draws for `root`, with the rows and the branches the draft has now. */
export const outline = (root: Node, state: FormState, options: OutlineOptions): Blocks => {
  const { drawn, order = [] } = options
  const drawable = (node: Node): boolean => !isMixed(node) && options.drawable(node)
  const isLeftOut = leavesOut(options)

  const at = (path: string): At => {
    const keyed = rowPath(state.rowKeys, path)
    return { name: nameOf(keyed), path: keyed }
  }

  const positions = new Map(order.map((name, position) => [name, position]))
  const byOrder = Order.mapInput(Order.Number, ({ path }: Place) => positions.get(nameOf(path)) ?? order.length)

  /** What a list holds, through the lists in it. */
  const itemsIn = (node: Node): ReadonlyArray<Node> =>
    node.type === "array" && node.rest !== undefined && !isMixed(node) && !drawable(node)
      ? [...node.elements, node.rest].flatMap(itemsIn)
      : [node]

  const opens = (node: Node): boolean =>
    drawable(node) || node.type === "struct"
    || (node.type === "union" && node.leaf === undefined && hasOwnTags(node))

  const isOwn = ({ node }: Place): boolean =>
    drawable(node) || (node.type !== "struct" && node.type !== "array" && node.type !== "union")

  const fieldsOf = ({ around, node, path }: Place<StructNode>): ReadonlyArray<Place> => {
    const within = new Set([...around, node.objects])
    return pipe(
      Object.entries(node.fields),
      Arr.filter(([key]) => key !== "_tag"),
      Arr.map(([key, field]): Place => ({ node: field, path: child(path, key), around: within })),
      Arr.sort(byOrder)
    )
  }

  const section = (place: Place<StructNode>): Blocks => {
    const { node, path } = place
    const optional = canGo(node)
    if (optional && !Predicate.isObject(get(state.draft, path))) return [{ ...at(path), type: "absent" }]
    const fields = fieldsOf(place)
    const blocks = fields.filter(isOwn).flatMap(draw)
    const held = fields.filter(Predicate.not(isOwn)).flatMap(draw)
    return optional || blocks.some(({ type }) => type !== "undrawn")
      ? [{ ...at(path), type: "section", optional, blocks }, ...held]
      : [...blocks, ...held]
  }

  const union = ({ around, node, path }: Place<UnionNode>): Blocks => {
    const tagPath = child(path, "_tag")
    const tag = at(tagPath)
    const held = get(state.draft, tagPath)
    const branch = node.branches.find(({ tags }) => tags.some((known) => known === held))
    return [
      ...(isLeftOut(tag.name, node.tag ?? node) ? [] : [{ ...tag, type: drawn.has(tag.name) ? "custom" : "tag" } as const]),
      ...(branch === undefined ? [] : fieldsOf({ node: branch.node, path, around }).flatMap(draw))
    ]
  }

  const list = ({ around, node, path }: Place<ArrayNode>): Block => ({
    ...at(path),
    type: "list",
    rows: rows(state, path).flatMap((row) => {
      const item = node.elements[row.index] ?? node.rest
      if (item === undefined) return []
      const blocks = unwrapped({ node: item, path: row.path, around })
      return [{ path: at(row.path).path, index: row.index, plain: drawable(item), blocks }]
    })
  })

  const draw = (place: Place): Blocks => {
    const { around, node, path } = place
    const here = at(path)
    if (isLeftOut(here.name, node)) return []
    if (drawn.has(here.name)) return [{ ...here, type: "custom" }]
    const items = itemsIn(node)
    if (items.some((item) => objectsIn(item).some((objects) => around.has(objects)))) {
      return node.required ? [{ ...here, type: "undrawn" }] : []
    }
    if (drawable(node)) return [{ ...here, type: "field" }]
    if (!items.every(opens)) return [{ ...here, type: "undrawn" }]
    return Match.value(node).pipe(
      Match.discriminators("type")({
        struct: (struct) => section({ ...place, node: struct }),
        union: (tagged) => union({ ...place, node: tagged }),
        array: (array) => [list({ ...place, node: array })]
      }),
      Match.orElse(() => [])
    )
  }

  /** The root and a row have no section of their own. */
  const unwrapped = (place: Place): Blocks =>
    place.node.type === "struct" ? fieldsOf({ ...place, node: place.node }).flatMap(draw) : draw(place)

  return unwrapped({ node: root, path: "", around: new Set() })
}
