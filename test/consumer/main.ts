import "@omega-effect/form/omega-form.css"
import { Effect } from "effect"
import { BrowserHost } from "effect/ui/html"
import { Page } from "./page.ts"

Effect.runFork(Effect.scoped(Effect.andThen(BrowserHost.mountEffect(Page, {}, document.body), Effect.never)))
