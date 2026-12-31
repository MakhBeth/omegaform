import type { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { Classes } from "../form/classes.ts"
import type { Shared } from "./field.ts"
import { markedPartsFor } from "./rows.ts"

/** Adds and removes a struct that can be missing. Both get its path, with row keys. */
interface SectionMessages<Msg> {
  readonly added: (path: string) => Msg
  readonly removed: (path: string) => Msg
}

/** `add` is for a struct that is missing, the others for one that is there. */
export const sectionPartsFor = <Msg>(
  p: Pick<Component.PartsHelper<Msg, unknown, Html.Elements>, "id" | "part">,
  { saving }: Pick<Shared, "saving">,
  classes: Classes,
  { added, removed }: SectionMessages<Msg>
) => {
  const { button, element } = markedPartsFor(p, saving, classes)
  return (path: string) => {
    const [titleId, removeId] = [p.id("section-title", path), p.id("section-remove", path)]
    return {
      add: button("section-add", added(path), { "data-path": path }),
      root: element("section", { tabindex: "-1", "data-path": path }),
      title: element("section-title", { id: titleId }),
      // Its own text, then the title of the section.
      remove: button("section-remove", removed(path), { id: removeId, "aria-labelledby": `${removeId} ${titleId}` })
    }
  }
}
