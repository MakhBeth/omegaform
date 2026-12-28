import { addons } from "storybook/manager-api"
import { create } from "storybook/theming"
import { onScheme } from "./scheme.ts"

const theme = (base: "light" | "dark") =>
  create({
    base,
    brandTitle: "OmegaForm",
    brandImage: "assets/logo.svg#still",
    brandTarget: "_self"
  })

addons.setConfig({ selectedPanel: "storybook/docs/panel" })

addons.register("omegaform/theme", (api) => {
  onScheme(addons.getChannel(), (scheme) => {
    // The logo is an image: it reads its scheme from here, not from the theme.
    document.documentElement.style.colorScheme = scheme
    api.setOptions({ theme: theme(scheme) })
  })
})
