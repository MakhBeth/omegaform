/** What the schema says about one field. Only types. */
import type { SchemaAST as AST } from "effect"

interface Base {
  /** The property as the schema declares it, before any encoding is followed. Defaults live here. */
  readonly ast: AST.AST
  readonly required: boolean
  /** What an emptied field holds. A schema that takes both reads as `"undefined"`. */
  readonly nullable: false | "null" | "undefined"
  readonly optionalKey: boolean
  readonly title: string | undefined
}

/** How a secret travels: the draft holds the text, and the decoder gets it as the schema wants it. */
export interface Secret {
  /** The schema decodes a `Redacted` (`Schema.Redacted`), not the bare value (`Schema.RedactedFromValue`). */
  /** The label the schema checks on the `Redacted` it decodes. */
  readonly label: string | undefined
}

interface Leaf extends Base {
  readonly secret: Secret | undefined
}

export interface StringMeta extends Leaf {
  readonly type: "string"
  readonly minLength?: number
  readonly maxLength?: number
  readonly format?: string
}

export interface NumberMeta extends Leaf {
  readonly type: "number"
  readonly integer: boolean
  readonly minimum?: number
  readonly maximum?: number
  readonly exclusiveMinimum?: number
  readonly exclusiveMaximum?: number
}

export interface BooleanMeta extends Leaf {
  readonly type: "boolean"
}

export interface DateMeta extends Leaf {
  readonly type: "date"
  /** What the draft holds: the text of `Schema.DateFromString`, text with a format of its own, or a `Date` itself. */
  readonly encoded: "iso" | "string" | "Date"
}

export interface SelectMeta extends Leaf {
  readonly type: "select"
  readonly options: ReadonlyArray<AST.LiteralValue>
}

export interface UnknownMeta extends Leaf {
  readonly type: "unknown"
}

export type FieldMeta = StringMeta | NumberMeta | BooleanMeta | DateMeta | SelectMeta | UnknownMeta
