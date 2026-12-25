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
        "Form",
        ["Ready", "With errors", "Saving", "Refused", "Clear", "Custom summary"],
        "Inputs",
        ["Text types", "Numbers", "Step buttons", "Choices", "Hints and tips", "Custom renderer", "Custom wrapper"],
        "Rows and branches",
        ["Arrays", "Unions"],
        "AutoGen",
        "Styling",
        ["Basics", "Custom theme", "Rules", "Parts", "Frameworks", "Classes", "Vite"],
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
