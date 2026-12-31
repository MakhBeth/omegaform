import * as Draft from "@omega-effect/form/Draft"
import * as Messages from "@omega-effect/form/Messages"
import { Effect, Result, Schema } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Page } from "./page.ts"

const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, {}))
if (!html.includes("value=\"Ada\"") || !html.includes("type=\"radio\"")) throw new Error(html)

// The values of a form, without its page.
const checked = Draft.check(Draft.make(Schema.Struct({ name: Schema.NonEmptyString })))
const said = Result.isFailure(checked) ? checked.failure.map((issue) => Messages.format(Messages.english, issue)) : []
if (said.join() !== "Enter a value") throw new Error(said.join())
