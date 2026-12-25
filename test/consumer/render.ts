import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Page } from "./page.ts"

const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, {}))
if (!html.includes("value=\"Ada\"") || !html.includes("type=\"radio\"")) throw new Error(html)
