import { Effect, Exit, Schema, Scope } from "effect"
import { Command, type View as Drawn } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { expect } from "vitest"
import { cdp } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"
import css from "../../src/ui/omega-form.css?inline"

/** A save that never ends. */
export class SaveForever extends Command.Service<SaveForever>()("SaveForever", {
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(() => Effect.never)
}

export type View = (h: Html.H<unknown>) => Drawn.Content<unknown, SaveForever>

/** Adds the stylesheet, after `before` and followed by `after`. Returns what takes them all out. */
export const useStyles = (
  { after = "", before = "" }: { readonly before?: string; readonly after?: string } = {}
): () => void => {
  const sheets = [before, css, after].map((text) => {
    const sheet = document.createElement("style")
    sheet.textContent = text
    document.head.append(sheet)
    return sheet
  })
  return () => {
    for (const sheet of sheets) sheet.remove()
  }
}

/** Mounts a form in a new element with that inline style. */
export const mountForm = async (view: View, { style = "" }: { readonly style?: string } = {}) => {
  const element = document.createElement("div")
  element.style.cssText = style
  document.body.append(element)
  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($) => $.model,
    view
  })
  const scope = Scope.makeUnsafe()
  await Effect.runPromise(
    BrowserHost.mountEffect(Page, {}, element).pipe(Effect.provide(SaveForever.layer), Scope.provide(scope))
  )
  await expect.poll(() => element.querySelector("select[aria-busy]")).toBeNull()
  return {
    element,
    close: async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      element.remove()
    }
  }
}

const luminance = (color: string): number => {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("no canvas")
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [red = 0, green = 0, blue = 0] = [...context.getImageData(0, 0, 1, 1).data].map((channel) => {
    const part = channel / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** WCAG contrast of two computed colours, painted on a canvas to read them as sRGB. */
export const contrast = (one: string, other: string): number => {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

export const reducedMotion = async (on: boolean): Promise<void> => {
  // SAFETY: the Playwright provider runs Chromium, where this is a CDP session.
  const session = cdp() as unknown as { readonly send: (method: string, params: unknown) => Promise<unknown> }
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "" }]
  })
}
