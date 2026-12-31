import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const SearchForm = OmegaForm.init().make("SearchForm", Schema.Struct({ words: Schema.String }))

  const Page = Html.component({
    name: "Page",
    props: Schema.Struct({ attrs: Schema.Record(Schema.String, Schema.String) }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      SearchForm.Form(h, {
        view: ({ root, submit }) =>
          root(h.form.attrs(h.props.attrs)).children(
            h.input.attrs({ type: "hidden", name: "token", value: "abc" }),
            SearchForm.Input(h, "words"),
            submit(h.button).children("Search")
          )
      })
  })

  const formTag = (attrs: Record<string, string>) =>
    HtmlServer.renderToHtml(Page, { attrs }).pipe(Effect.map(({ html }) => /<form[^>]*>/.exec(html)?.[0] ?? html))

  it.effect("posts when the browser submits the form itself", () =>
    Effect.gen(function*() {
      assert.include(yield* formTag({}), "method=\"post\"")
      assert.include(yield* formTag({ action: "/search" }), "action=\"/search\"")
    }))

  it.effect("leaves alone a method the page chose", () =>
    Effect.gen(function*() {
      const tag = yield* formTag({ method: "get" })
      assert.include(tag, "method=\"get\"")
      assert.notInclude(tag, "post")
      const upper = yield* formTag({ METHOD: "get" })
      assert.include(upper, "method=\"get\"")
      assert.notInclude(upper, "post")
    }))
}
