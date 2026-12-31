/** Attributes that several controls set or ask about. */
export type Attrs = Readonly<Record<string, string | undefined>>

/** For a text that isn't prose. */
export const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

/** Saving sets `disabled` in `attrs` too. */
export const isLocked = (attrs: Attrs): boolean => attrs.disabled !== undefined || attrs.readonly !== undefined
