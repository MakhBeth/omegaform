import { userEvent, within } from "storybook/test"

/** Presses a button while the story loads, and keeps the focus out of it until somebody uses the page. */
export const press = async (canvas: HTMLElement, name: string): Promise<void> => {
  const used = new AbortController()
  const { signal } = used
  canvas.addEventListener("focusin", ({ target }) => {
    // The summary, which only the form can focus. A Tab that comes from outside the page must work.
    if (target instanceof HTMLElement && target.tabIndex < 0) target.blur()
  }, { signal })
  for (const event of ["pointerdown", "keydown"]) {
    // The events of `userEvent` are not trusted.
    addEventListener(event, ({ isTrusted }) => {
      if (isTrusted) used.abort()
    }, { capture: true, signal })
  }
  const button = within(canvas).getByRole("button", { name })
  await userEvent.click(button)
  button.blur()
}
