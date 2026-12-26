import { Source as Block, type SourceProps } from "@storybook/addon-docs/blocks"
import { docsTheme } from "./docs-theme.ts"

/** The one of Storybook is always light, whatever the theme of the page. */
export const Source = (props: SourceProps): ReturnType<typeof Block> =>
  Block({ ...props, dark: docsTheme.base === "dark" })
