import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Article = Schema.Struct({
  title: Schema.NonEmptyString,
  summary: Schema.NullOr(Schema.String)
})

const form = OmegaForm.init()

const ArticleForm = form.make("ArticleForm", Article)

const Message = UiSchema.TaggedEnum({ Published: { title: Schema.String } })

export const ArticlePage = Html.component({ name: "ArticlePage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { title }) => title,
  view: (h, published) =>
    h.div(
      h.header.attr("class", "page-header").children(
        h.p("New article"),
        h.button.attrs({ type: "submit", form: "article" }).children("Publish")
      ),
      ArticleForm.Form(h, {
        onEmit: { Submitted: ({ value }) => Message.Published({ title: value.title }) },
        view: ({ root }) =>
          root(h.form.attr("id", "article")).children(
            ArticleForm.Errors(h),
            ArticleForm.Input(h, "title"),
            ArticleForm.Input(h, "summary", { kind: "textarea" }),
            published === "" ? null : h.p(`Published: ${published}`)
          )
      })
    )
})
