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
  onScheme(addons.getChannel(), (scheme) => api.setOptions({ theme: theme(scheme) }))
})
