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
        "Quick start",
        "Agents.md",
        "Benchmark",
        "Form",
        ["Ready", "With errors", "Saving", "Refused", "Clear", "Submit outside"],
        "Inputs",
        ["Text types", "Numbers", "Step buttons", "Choices", "Dates and times", "Hints and tips"],
        "Rows and branches",
        ["Arrays", "Empty rows", "Unions"],
        "QOL",
        ["Leaving", "Persistence (WIP)"],
        "AutoGen",
        [
          "Basics",
          "Pick, omit and order",
          "Labels",
          "Draw by hand",
          "Structs that can be missing",
          "Fields left out",
          "Recursion",
          "Two columns"
        ],
        "Customization",
        ["Shared setup", "Custom UI", "Effect UI", "Wrapper", "Summary", "Custom kind", "Override kind"],
        "Styling",
        ["Basics", "Custom theme", "Rules", "Parts", "Frameworks", "Classes", "Vite"],
        "Translations",
        ["Custom copy", "Translated", "Live switch", "External i18n"],
        "Linting",
        ["Setup", "Form", "Fields and schemas", "Rows and unions", "Wrappers and renderers"]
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
