import { defineMain } from "@makhbeth/storybook-effect-ui/node"

export default defineMain({
  addons: ["@storybook/addon-docs"],
  core: { disableWhatsNewNotifications: true },
  features: { controls: false, actions: false },
  framework: { name: "@makhbeth/storybook-effect-ui", options: {} },
  staticDirs: [{ from: "../assets", to: "/assets" }],
  storySorts: [{
    order: [
      "OmegaForm",
      [
        "README",
        "Styling",
        ["Basics", "Rules", "Parts", "Frameworks"],
        "Form",
        ["Ready", "With errors", "Saving", "Refused", "Clear", "Custom summary", "Custom theme"],
        "Inputs",
        ["Text types", "Numbers", "Step buttons", "Choices", "Hints and tips", "Custom renderer", "Custom wrapper"],
        "Translations",
        ["Custom copy", "Translated", "Live switch", "External i18n"]
      ]
    ]
  }],
  stories: [
    "../stories/**/*.mdx",
    "../stories/**/*.stories.ts",
    "../src/**/*.mdx",
    "../src/**/*.stories.ts"
  ]
})
