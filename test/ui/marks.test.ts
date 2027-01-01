import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const News = Schema.Struct({ name: Schema.String, news: Schema.Boolean })

const Box = Html.component({ name: "Box", props: Schema.Struct({ id: Schema.String }), model: Schema.Null, message: Schema.Never })
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.label.attrs({ "data-box": "", for: h.props.id }).children("News")
  })

const formWith = (news: OmegaForm.Renderer<boolean>) => {
  const NewsForm = OmegaForm.init({ inputs: { news } }).make("NewsForm", News)
  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      NewsForm.Form(h, {
        view: ({ root }) =>
          root(h.form).children(
            h.div.attr("class", "row").children(NewsForm.Input(h, "name"), NewsForm.Input(h, "news", { kind: "news" }))
          )
      })
  })
  return Effect.map(HtmlServer.renderToHtml(Page, {}), ({ html }) => html.replaceAll(/<!--.*?-->/g, ""))
}

it.effect("a control drawn by a component of its own is directly in the row", () =>
  Effect.gen(function*() {
    const html = yield* formWith(OmegaForm.renderer<boolean>((h, f) => Box(h, { props: { id: f.id } })))
    assert.match(html, /<div class="row"><div data-omega-form="field".*<\/div><label data-box/)
  }))

it.effect("a control drawn as an element has the hidden input inside", () =>
  Effect.gen(function*() {
    const html = yield* formWith(OmegaForm.renderer<boolean>((h, f) => h.label.attr("data-box", "").children(f.control(h.input))))
    assert.match(html, /<\/div><label data-box><input[^>]*><input[^>]*name="news\.box"[^>]*><\/label>/)
  }))

it.effect("a control drawn as a bare input stays one", () =>
  Effect.gen(function*() {
    const html = yield* formWith(OmegaForm.renderer<boolean>((h, f) => f.control(h.input.attr("type", "checkbox"))))
    assert.match(html, /<\/div><input[^>]*name="news"[^>]*><\/div>/)
  }))
