import { userEvent, within } from "storybook/test"

/** Presses a button while the story loads. The form can't take the focus until somebody uses the page. */
export const press = async (canvas: HTMLElement, name: string): Promise<void> => {
  const used = new AbortController()
  const { signal } = used
  canvas.addEventListener("focusin", ({ target }) => {
    if (target instanceof HTMLElement) target.blur()
  }, { signal })
  for (const event of ["pointerdown", "keydown"]) {
    // The events of `userEvent` are not trusted.
    addEventListener(event, ({ isTrusted }) => {
      if (isTrusted) used.abort()
    }, { capture: true, signal })
  }
  await userEvent.click(within(canvas).getByRole("button", { name }))
}
