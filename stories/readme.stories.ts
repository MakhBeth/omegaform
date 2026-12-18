import { componentStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Schema } from "effect"
import { Html, Markdown, MarkdownParser } from "effect/ui/html"
import readmeSource from "../README.md?raw"
import "./readme.css"

const readme = MarkdownParser.parseMarkdown(readmeSource)

const repoBase = "https://github.com/MakhBeth/omegaform/blob/main/"

const resolveHref = (url: string) =>
  /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("#")
    ? url
    : `${repoBase}${url}`

const ReadmePage = Html.component({
  name: "Readme",
  model: Schema.Void,
  message: Schema.Never
}).make({
  init: () => undefined,
  update: () => undefined,
  view: (h) =>
    h.article.class("omega-readme").children(
      Markdown.view(h, readme, {
        views: {
          Link: (h, link, content) => {
            const href = resolveHref(link.url)
            const base = h.a.attr("href", href)
            const element = href.startsWith("#")
              ? base
              : base.attrs({ target: "_blank", rel: "noopener noreferrer" })
            return element.children(content)
          }
        }
      })
    )
})

const meta: Meta = {
  title: "OmegaForm",
  component: componentStory(ReadmePage)
}

export default meta

export const Readme: StoryObj = {
  name: "README"
}
