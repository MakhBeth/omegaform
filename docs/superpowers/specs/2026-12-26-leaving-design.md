# Leaving with unsaved changes: design

Design from 2026-12-26 for the warning of phase 9 of the [roadmap](../../../TODO.md). Persistence, the other point of the phase, isn't here. It starts from the [clean form after saving](2026-12-26-values-from-outside-design.md).

## What people get

People change "Ada" to "Grace" and close the tab, follow a link or close the dialog. Today Grace is lost. With `OmegaForm.Leaving` around the forms, they are asked first. One in the layout of the app is enough for all its pages.

`Leaving` holds them, and says three things: someone wants to leave (`asking`), `stay` and `discard`. The app draws the question, writes its words and decides about drafts.

## From Vue

| Vue | Here |
|---|---|
| `preventWindowExit: "prevent"` | `Leaving` around the form |
| `"prevent-and-reset"` | Nothing to choose: a saved form is always clean |
| `usePreventClose` in every form, `useOnClose` in the dialog | `closing`, `Closed` and `Stayed` on `Leaving` |
| `ignorePreventCloseEvents` | `askBeforeLeaving: false` in the `props` of `Form`. With one `Leaving` in the layout, no form can go outside it |
| `confirm()` with the key `form.unsaved_changes_confirm` | The question of the app |
| No links | Links, with the router of Effect UI |

Vue asks with `confirm()`, one text and its translation. Here the words are the app's, so `DialogBlockingI18n` has only one half to translate: a clean form closes without a question. If a ready question is wanted, the smallest one is a component that takes the parts of `Leaving` and reads its words from `trans`, beside `Leaving` and not in it.

## Cases

| Case | What happens |
|---|---|
| A change is undone | The form is clean: no question |
| A save succeeds, then the page navigates | No question |
| A save is refused | Still a question |
| Someone leaves during a save | They wait. Saved and clean, they go. Otherwise the question comes, also when a clean form was refused: the refusal would go unread |
| One form was refused earlier, and another saves | They go: that refusal was already seen |
| A save closes the dialog, and someone follows a link in the meantime | Both: the link goes on, then the dialog closes |
| `discard` during a save | Nothing: the write may already be done |
| Written from outside during a save | Still dirty, so a question |
| Two forms | One question. `discard` resets both |
| A dialog over a page, each with its own `Leaving` | A link asks once, and `discard` resets both. Closing the dialog leaves the page alone. A newer link replaces the one waiting in the other, so there is never a second question |
| A form disappears | It counts no more |
| `reset` | Clean. `clear` too: the empty values are the new start |

`discard` resets the forms, so one that stays on the page is clean and shows it. The next edit is held again.

## How it works

- A report changes when a form becomes dirty or clean, not on each key. Only then is the `view` of `Leaving` drawn again, and the pages in it, being components, are not.
- The form reports `dirty`, `saving` and `refused`, with its id, to an optional shared key. `refused` is the outcome of the last save, not its errors, which can be an empty list. The id tells a new refusal from one already seen. Without a `Leaving` above, nothing is computed and `Leaving` isn't in the bundle.
- One hold for all the forms: `router.block`, which `BrowserRouter` turns into the browser's warning too. Without a router, a `beforeunload` listener.
- The router tells a new link only to the last hold. That one tells the others on the same router, and they forget the link they were waiting for: a dialog, the page under it or a panel beside it.
- The router is looked up when the hold starts, so its lack isn't an error of the compiler: an app without one still keeps the tab and the dialog.
- The hold is a `Subscription.direct`. A Stream drops what waits in its queue when it stops, and a page that navigates right after its save stayed where it was.

A form with one field, minified and with gzip, on 2026-12-27: 137,157 bytes without `Leaving`, 140,320 with it.

## Approaches

| Approach | Why, or why not |
|---|---|
| **A component around the forms** | One question for many forms, and a dialog fits in it |
| An option of `make` | Each form would ask on its own, and two forms would ask twice |
| Parts of `Form`, such as `asking` | The same, and every form would pay for it |

## Known limits

- Closing a dialog isn't leaving the page, so a dialog with a form takes its own `Leaving`, also with one in the layout.
- Back and forward can only be undone: the address changes and comes back.
- The browser may not ask when the tab closes, above all on a phone. Only drafts save what people wrote.
- With a `Leaving` in another, the one that started to hold last asks about a link, and its words count for both. If a form in the other one is saving, that one waits for the save, and asks if it is refused.
- A `save` that never ends holds people too. It must always end, as `make` says already.
