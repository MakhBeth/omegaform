import { addons } from "storybook/preview-api"
import { themes } from "storybook/theming"
import { onScheme } from "./scheme.ts"

export let docsTheme = themes.light

onScheme(addons.getChannel(), (scheme) => {
  docsTheme = themes[scheme]
})
