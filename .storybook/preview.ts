import { DocsContainer, type DocsContainerProps } from "@storybook/addon-docs/blocks"
import { UPDATE_GLOBALS } from "storybook/internal/core-events"
import { addons } from "storybook/preview-api"
import { themes } from "storybook/theming"
import "./preview.css"
import { onScheme } from "./scheme.ts"

export const globalTypes = {
  theme: {
    description: "Theme",
    toolbar: {
      icon: "mirror",
      dynamicTitle: true,
      items: [
        { value: "system", title: "System", icon: "browser" },
        { value: "light", title: "Light", icon: "sun" },
        { value: "dark", title: "Dark", icon: "moon" }
      ]
    }
  }
}

export const initialGlobals = { theme: "system" }

let docsTheme = themes.light

const channel = addons.getChannel()

onScheme(channel, (scheme, theme) => {
  document.documentElement.dataset["theme"] = theme
  docsTheme = themes[scheme]
})

// An open docs page draws itself again only when the globals change.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => channel.emit(UPDATE_GLOBALS, { globals: {} }))

export const parameters = {
  docs: {
    // Remove this line with the first @makhbeth/storybook-effect-ui after 0.2.0, which sets it.
    story: { inline: true },
    container: (props: DocsContainerProps) => DocsContainer({ ...props, theme: docsTheme })
  }
}
