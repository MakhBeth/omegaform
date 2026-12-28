import { Effect, Exit, Scope } from "effect"
import { BrowserHost } from "effect/ui/html"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { UnfilledPage } from "../../stories/rows/unfilled.ts"

it("moves the focus to the button when Enter takes out the row it was in", async () => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  await Effect.runPromise(BrowserHost.mountEffect(UnfilledPage, {}, container).pipe(Scope.provide(scope)))
  // Three rows in the form without the option, then the ones of the form with it.
  const names = page.getByLabelText("Name")
  await userEvent.click(names.nth(4))
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => names.elements().length).toBe(4)
  await expect.element(page.getByRole("button", { name: "Save" }).nth(1)).toHaveFocus()
  await Effect.runPromise(Scope.close(scope, Exit.void))
  container.remove()
})
