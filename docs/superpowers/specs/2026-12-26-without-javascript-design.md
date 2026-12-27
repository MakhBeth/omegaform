# Forms without JavaScript: design

Design from 2026-12-26. On a page drawn on the server, a form works before its code has loaded, and without JavaScript. Once the code runs, the same form saves in place as before. How to use it is in [*Without JavaScript*](../../../stories/form/without-javascript.mdx).

## The split

OmegaForm reads a post and draws the form from it. The app owns the route, the token, the protection against forged posts, the redirect, and the service that saves. OmegaForm knows nothing about HTTP.

## Choices

| Choice | Why |
| --- | --- |
| `OmegaForm.read(form, data)`, not `form.read(data)` | A bundler can't leave out a property of an object. As a function of its own it stays out of a page that only draws the form |
| Reading walks the schema, not the names in the post | A name out of the schema is never looked at, and a row number never makes a list longer than the post |
| It writes with the same `write` as an edit on the page, and checks with the same decoder | One set of rules for what empties a field and what is valid |
| A field that isn't in the post keeps its `initial` value | As in the browser, where a field nobody draws is saved with its initial value |
| Radios, checkbox groups and lists send an empty value too | Otherwise "nothing ticked" and "not on the page" look the same |
| A hidden input says which branch of a union was on the page (`pet._tag.drawn`) | People choose another branch and submit: the fields in the post are of the old one. Two branches may use one name for different things |
| A hidden input marks a checkbox (`news.box`), a time (`opens.time`) and a password (`pin.secret`) | The post alone doesn't say that a box was on the page, that `9pm` is a time, or that a plain string is a password. The controls keep their names |
| `state` is a whole form session | The page draws it without any code of its own |
| Posted passwords and files are removed from `state` | People enter them again, as on most sites. The field says "Enter it again" |
| A value that doesn't match the schema's type is removed from `state` | The view reads `values` using the schema's types, and anyone can post `oops` for a date |
| The draft isn't completed again after being read | Completing it would put the default back into a field people cleared |

## Waking up

The server sends the state of each component with the page. The one of a form didn't fit in JSON, so the browser drew the form again and what people had typed was lost. Now it does, and the browser goes on from the elements that are there.

A form that holds a value JSON can't represent, such as a file, still starts over from the beginning. A form with a secret in `initial` doesn't: what reaches the frontend is not secret.

## Known limits

- The buttons that need code are drawn and do nothing: ×, − and +, "Add", "Remove".
- The server knows the options of the schema, not those passed to `Input`. A field with its own `options` sends their value as text, and the schema judges it.
- A list with no rows sends nothing, so `read` can't tell it apart from a list the page doesn't draw, and treats it as empty.
- Without the `Errors` summary nothing takes the focus on a page drawn from a post.

## Later: rows and branches

Adding and removing a row, or a section, without JavaScript needs:

- a button that submits, `name="_add" value="people"` or `name="_remove" value="people.1"`, instead of `type="button"`. The code goes on handling its click
- `read` to notice it, apply `addRow` or `removeRow` from the core to the draft, and give a state without errors, since people haven't finished
- a third answer next to `ok`, so that the app draws the page again without saving
- Enter in a field to press the submit button and not the first "Remove", which comes before it in the page

A choice that changes the fields already works in two steps: submit, and the page comes back with the new fields. They show "Enter a value" before anyone saw them. The same third answer, for a post with a new `_tag`, would draw them without errors.
