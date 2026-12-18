import { defineMain } from "@makhbeth/storybook-effect-ui/node"

export default defineMain({
  addons: ["@storybook/addon-docs"],
  core: { disableWhatsNewNotifications: true },
  framework: { name: "@makhbeth/storybook-effect-ui", options: {} },
  stories: [
    "../stories/**/*.mdx",
    "../stories/**/*.stories.ts",
    "../src/**/*.mdx",
    "../src/**/*.stories.ts"
  ]
})
