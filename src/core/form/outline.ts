/** What a form draws for a schema by itself: its fields, sections and lists, with the rows and branches it has now. */
import { Array as Arr, Order, Predicate, SchemaAST as AST } from "effect"
import { child, contains, get, nameOf, segments } from "../path.ts"
import { canGo } from "./draft.ts"
import type { Model } from "./model.ts"
import { endOf, fieldsOf, isRequired, type Kind, kindOf, membersOf, rowIn, tagsOf } from "./read.ts"
import { keysOf } from "./rows.ts"

export interface Selection {
  readonly pick?: ReadonlyArray<string> | undefined
  readonly omit?: ReadonlyArray<string> | undefined
}

export interface OutlineOptions extends Selection {
  readonly order?: ReadonlyArray<string> | undefined
  /** The names with a function in `draw`. */
  readonly drawn: ReadonlySet<string>
  /** Whether one input can draw it. */
  readonly drawable: (ast: AST.AST) => boolean
}

// Every `path` has the keys of its rows. Every `name` is `nameOf(path)`.
interface At {
  readonly name: string
  readonly path: string
}

export type Block =
  // One member each: `Match` gives a member with several types to no handler.
  | At & { readonly type: "field" }
  | At & { readonly type: "custom" }
  | At & { readonly type: "undrawn" }
  /** The choice of a branch. `path` ends in `_tag`. The fields of the branch follow as blocks of their own. */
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

/** A part of the schema, where the draft has it. */
interface Place {
  readonly ast: AST.AST
  readonly path: string
  /** The same with the index of each row, which leads to its value. */
  readonly now: string
  /** The structs it is in. */
  readonly around: ReadonlySet<AST.Objects>
}

const rowsIn = ({ list }: Kind): ReadonlyArray<AST.AST> => list === undefined ? [] : [...list.elements, ...list.rest]

/** Whether the names in `keys` lead somewhere in `ast`, on any branch and through its rows. */
const reaches = (ast: AST.AST, keys: ReadonlyArray<string>): boolean => {
  const [key, ...rest] = keys
  if (key === undefined) return true
  const kind = kindOf(ast)
  return rowsIn(kind).some((row) => reaches(row, keys)) || kind.structs.some((struct) => {
    const field = fieldsOf(struct).get(key)
    return field !== undefined && reaches(field, rest)
  })
}

/** Whether a field stays off the page. */
export const leavesOut = ({ omit = [], pick }: Selection) => (name: string, ast: AST.AST): boolean =>
  omit.some((left) => contains(left, name))
  || (pick !== undefined && !pick.some((picked) =>
    contains(picked, name)
    || (contains(name, picked) && reaches(ast, segments(picked).slice(segments(name).length)))
  ))

/** Whether the first rows of a list differ from the others, as in a tuple with a rest. */
export const isMixed = ({ list }: Kind): boolean =>
  list !== undefined && list.elements.some((element) => element !== list.rest[0])

const isStruct = ({ isUnion, structs }: Kind) => structs.length === 1 && !isUnion

const isTagged = ({ isUnion, leaves, steps, structs }: Kind): boolean => {
  const tags = structs.flatMap(tagsOf)
  return isUnion && leaves.length === 0
    && !membersOf(steps).some((member) => AST.isArrays(endOf(member)))
    && structs.every((struct) => tagsOf(struct).length > 0) && new Set(tags).size === tags.length
}

/** The blocks a form draws, with the rows and the branches its draft has now. */
export const outline = (ast: AST.AST, model: Model, options: OutlineOptions): Blocks => {
  const { drawn, order = [] } = options
  const drawable = (ast: AST.AST): boolean => !isMixed(kindOf(ast)) && options.drawable(ast)
  const isLeftOut = leavesOut(options)
  const at = (path: string): At => ({ name: nameOf(path), path })

  const positions = new Map(order.map((name, position) => [name, position]))
  const byOrder = Order.mapInput(Order.Number, ({ path }: Place) => positions.get(nameOf(path)) ?? order.length)

  /** What a list holds, through the lists in it. */
  const itemsIn = (ast: AST.AST): ReadonlyArray<AST.AST> => {
    const kind = kindOf(ast)
    return kind.list === undefined || kind.list.rest.length === 0 || isMixed(kind) || drawable(ast)
      ? [ast]
      : rowsIn(kind).flatMap(itemsIn)
  }

  const opens = (ast: AST.AST): boolean => drawable(ast) || isStruct(kindOf(ast)) || isTagged(kindOf(ast))

  const isOwn = ({ ast }: Place): boolean => {
    const { list, structs } = kindOf(ast)
    return drawable(ast) || (list === undefined && structs.length === 0)
  }

  const fieldsIn = (struct: AST.Objects, { around, now, path }: Place): ReadonlyArray<Place> => {
    const within = new Set([...around, struct])
    return Arr.sort(
      [...fieldsOf(struct)].flatMap(([key, ast]): ReadonlyArray<Place> =>
        key === "_tag" ? [] : [{ ast, path: child(path, key), now: child(now, key), around: within }]),
      byOrder
    )
  }

  const section = (struct: AST.Objects, place: Place): Blocks => {
    const { ast, now, path } = place
    const optional = canGo(ast)
    if (optional && !Predicate.isObject(get(model.draft, now))) return [{ ...at(path), type: "absent" }]
    const fields = fieldsIn(struct, place)
    const blocks = fields.filter(isOwn).flatMap(draw)
    const held = fields.filter(Predicate.not(isOwn)).flatMap(draw)
    return optional || blocks.some(({ type }) => type !== "undrawn")
      ? [{ ...at(path), type: "section", optional, blocks }, ...held]
      : [...blocks, ...held]
  }

  const union = ({ structs }: Kind, place: Place): Blocks => {
    const tag = at(child(place.path, "_tag"))
    const held = get(model.draft, child(place.now, "_tag"))
    const branch = structs.find((struct) => tagsOf(struct).some((known) => known === held))
    return [
      ...(isLeftOut(tag.name, place.ast) ? [] : [{ ...tag, type: drawn.has(tag.name) ? "custom" : "tag" } as const]),
      ...(branch === undefined ? [] : fieldsIn(branch, { ...place, around: new Set(place.around) }).flatMap(draw))
    ]
  }

  const list = (rows: AST.Arrays, { around, now, path }: Place): Block => ({
    ...at(path),
    type: "list",
    rows: keysOf(model, now).keys.flatMap((key, index) => {
      const ast = rowIn(rows, index)
      if (ast === undefined) return []
      const row = child(path, `#${key}`)
      const blocks = unwrapped({ ast, path: row, now: child(now, String(index)), around })
      return [{ path: row, index, plain: drawable(ast), blocks }]
    })
  })

  const draw = (place: Place): Blocks => {
    const { around, ast, path } = place
    const here = at(path)
    if (isLeftOut(here.name, ast)) return []
    if (drawn.has(here.name)) return [{ ...here, type: "custom" }]
    const items = itemsIn(ast)
    if (items.some((item) => kindOf(item).structs.some((struct) => around.has(struct)))) {
      return isRequired(ast) ? [{ ...here, type: "undrawn" }] : []
    }
    if (drawable(ast)) return [{ ...here, type: "field" }]
    if (!items.every(opens)) return [{ ...here, type: "undrawn" }]
    const kind = kindOf(ast)
    const [struct] = kind.structs
    if (kind.list !== undefined) return [list(kind.list, place)]
    return struct !== undefined && isStruct(kind) ? section(struct, place) : union(kind, place)
  }

  /** The root and a row have no section of their own. */
  const unwrapped = (place: Place): Blocks => {
    const kind = kindOf(place.ast)
    const [struct] = kind.structs
    return struct !== undefined && isStruct(kind) ? fieldsIn(struct, place).flatMap(draw) : draw(place)
  }

  return unwrapped({ ast, path: "", now: "", around: new Set() })
}
