import { addons } from "storybook/manager-api"
import { create } from "storybook/theming"

addons.setConfig({
  selectedPanel: "storybook/docs/panel",
  theme: create({
    base: "light",
    brandTitle: "OmegaForm",
    brandImage: "assets/logo.svg#still",
    brandTarget: "_self"
  })
})
