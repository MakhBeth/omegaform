import { defineMain } from "@makhbeth/storybook-effect-ui/node"

export default defineMain({
  core: { disableWhatsNewNotifications: true },
  framework: { name: "@makhbeth/storybook-effect-ui", options: {} },
  stories: ["../stories/**/*.stories.ts", "../src/**/*.stories.ts"]
})
