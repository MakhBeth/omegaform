import { GLOBALS_UPDATED, SET_GLOBALS } from "storybook/internal/core-events"

type Theme = "system" | "light" | "dark"

type Channel = {
  readonly on: (event: string, listener: (payload: { readonly globals: { readonly theme: Theme } }) => void) => void
}

const system = matchMedia("(prefers-color-scheme: dark)")

/** Calls back with the theme of the toolbar and the scheme it means now, also when the system changes. */
export const onScheme = (channel: Channel, change: (scheme: "light" | "dark", theme: Theme) => void): void => {
  let theme: Theme = "system"
  const tell = () => change(theme === "dark" || (theme !== "light" && system.matches) ? "dark" : "light", theme)
  for (const event of [SET_GLOBALS, GLOBALS_UPDATED]) {
    channel.on(event, ({ globals }) => {
      theme = globals.theme
      tell()
    })
  }
  system.addEventListener("change", tell)
  tell()
}
