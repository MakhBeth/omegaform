# Form Minimo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Da uno Schema a un form Effect UI che si compila, si invia e spiega gli errori: `OmegaForm.init`, `make`, `Form`, `Input` di testo, `Errors` e `Status`.

**Architecture:** Le regole su quando validare e quali errori mostrare stanno in una sessione pura nel core, provata senza UI. `Form` è un componente headless che tiene la sessione nel Model e la condivide con `shares`. `Input` ed `Errors` la leggono con `reads` e scrivono con `$.send`.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/kit`), `vitest` 5.1.2. Nuovi, solo per i test: `@vitest/browser-playwright` 5.1.2, `playwright` 1.65.2.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), con le [regole UX](../../../README.md#ux-principles) e la [fase 2 del TODO](../../../TODO.md#fase-2-form-minimo).

**Provato prima di scrivere:** un prototipo usa e getta su `effect` 4.2.1, con `strict` ed `exactOptionalPropertyTypes`, ha confermato i tipi generici divisi su più file, Invio e focus in Chromium, e tutti i comportamenti contrassegnati con ✓.

> **Dopo l'esecuzione, 2026-12-18:** Davide ha tolto `isSecret` e il `type="password"` automatico: ciò che arriva al frontend non è segreto. Le voci sui segreti qui sotto non valgono più.

## Global Constraints

- Unica dipendenza runtime: `effect` 4.2.1, versione esatta. Le nuove dipendenze sono `devDependencies`, a versione esatta.
- `src/core/` non importa da `effect/ui`. `src/ui/` importa il core dai singoli file, come fa il core stesso.
- `strict` ed `exactOptionalPropertyTypes` attivi. Nessun `any` nelle firme pubbliche.
- Al massimo una decodifica completa per revisione della bozza. Leggere `isValid` o disegnare non decodifica mai.
- Il valore decodificato non entra mai nel Model: esce solo verso `save` o con `Submitted`, e una volta consegnato non si riusa.
- Testi predefiniti in inglese, sempre sostituibili da `trans`.
- Ogni task finisce con `pnpm verify` e `pnpm lint:anti-slop` verdi e un commit, senza righe di attribuzione.

## Scelte di questa fase

- **`Input` e `field` accettano solo campi di testo.** Il path compila se il valore codificato, tolti `null` e `undefined`, è esattamente `string`: è la regola di compatibilità del design applicata all'unico renderer. Numeri, `Literals`, `Redacted` e contenitori danno errore di compilazione fino alla fase 4, invece di un input che scrive il tipo sbagliato.
- **`init` accetta solo `trans`.** `inputs`, `frame` ed `errors` arrivano con il registro, nella fase 4.
- **Niente classi né CSS**, e niente attributi `autocapitalize`, `autocorrect`, `spellcheck`: fase 4.
- **`aria-required` al posto di `required`.** Alcuni lettori di schermo annunciano "non valido" su un campo `required` ancora vuoto, prima di ogni submit.

## Review Focus

1. Segreto codificato come stringa, da solo, dentro una struct segreta o in una union come "vuoto oppure password": quello che si digita non si legge sullo schermo. → Task 1, 3 e 4
2. Doppio submit durante il salvataggio: un solo `Submitted`. → Task 3
3. Errore del server su un campo poi corretto, seguito da un submit fermato dallo Schema: il vecchio errore non ricompare. → Task 2
4. Risposta del server che arriva dopo un reset: non si mostra sulla bozza nuova. → Task 2
5. Stesso campo con un errore dello Schema e uno del server: una sola voce nel riepilogo. → Task 5

## File

| File | Responsabilità |
|---|---|
| `src/core/validate.ts`, `label.ts`, `meta.ts` | errore e label del `_tag`, segreti riconosciuti ovunque |
| `src/core/session.ts` | quando si valida e che cosa si mostra, memoria della decodifica |
| `src/core/shape.ts` | tipi `Initial`, `Draft`, `Holds` |
| `src/ui/field.ts` | valore, label, errori e attributi ARIA di un campo, usati da `Form` e `Input` |
| `src/ui/form.ts`, `input.ts`, `errors.ts`, `status.ts` | un componente ciascuno |
| `src/init.ts`, `src/index.ts` | `init` e `make`; `export * as OmegaForm from "./init.ts"` |
| `vitest.config.ts` | progetti `node` e `browser` |

---

### Task 1: `_tag` e segreti nel core

**Files:** Modify `src/core/validate.ts`, `src/core/label.ts`, `src/core/meta.ts`, `src/core/index.ts`. Test: `test/core/validate.test.ts`, `test/core/label.test.ts`, `test/core/meta.test.ts`

**Interfaces — Produces:**

```ts
const isSecret: (root: Node, path: string, draft?: unknown) => boolean   // meta.ts
```

`makeValidator` conserva la firma. `fieldLabel` accetta anche `undefined` in `label`, `trans` e `i18nNamespace`, perché le props opzionali di Effect UI arrivano così.

- [x] Test che falliscono sul validatore. `Shape` è `Union([Struct({ _tag: Literal("Circle"), radius }), Struct({ _tag: Literal("Square"), side })])`. ✓

| Schema e bozza | Errore atteso |
|---|---|
| `{ shape: Shape }`, `shape: {}` | `shape._tag`: `The field cannot be empty` |
| `{ shape: Shape }`, `shape: { _tag: "No" }` | `shape._tag`: `The entered value is not a valid select: Circle, Square` |
| `{ shape: NullOr(Shape) }`, `shape: {}` | `shape._tag`: `The field cannot be empty` |
| `Shape` alla radice, `{}` | `_tag`: `The field cannot be empty` |
| `{ rows: Array(Shape) }`, `rows: [{}]` | `rows.0._tag`: `The field cannot be empty` |
| `{ shape: Union([Circle, Square, String]) }`, `shape: {}` | resta su `shape`: la union ha anche un membro senza campi |
| `{ u: Union([Struct({ _tag: Literal("A"), a }), Struct({ b: NonEmptyString })]) }`, `u: { b: "" }` | resta `u.b`: un ramo non vuole il tag |
| lo stesso con `_tag: optionalKey(Literal("B"))` nel secondo ramo | resta `u.b`: lì il tag può mancare |

- [x] Test che falliscono sulla label: `shape._tag` senza traduzioni né titolo → `Shape`; `rows.0._tag` → `Rows`; con `trans` la chiave resta `general.fields.shape._tag`; `_tag` alla radice resta `_tag`.
- [x] Test che falliscono su `isSecret`. ✓ Vero per `RedactedFromValue(String)`, anche in `NullOr` e in una riga; per `card.pin` con `card: RedactedFromValue(Struct({ pin: String }))`; per `Union([Literal(""), RedactedFromValue(String)])`. Falso per una stringa accanto a un segreto nella stessa riga.
- [x] Eseguire `pnpm test`: falliscono solo i casi nuovi.
- [x] Implementare. L'errore si sposta nel ramo `AnyOf` di `collect`, quando l'`AnyOf` non ha errori interni, cioè quando per Effect nessun ramo è applicabile, e `lookup` trova una union con `tag`, senza `leaf`, il cui `_tag` nella bozza non è tra le opzioni. Un `message` scritto nello Schema vince sul testo. `isSecret` guarda il nodo al path e tutti quelli che lo contengono, e per ognuno ogni membro della union (`membersOf`), non solo quello che descrive il campo.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(core): report a missing tag on the tag and find every secret`.

### Task 2: Sessione

**Files:** Create `src/core/session.ts`. Modify `src/core/index.ts`. Test: `test/core/session.test.ts`

**Interfaces — Consumes:** `init`, `change`, `submit`, `reset`, `rejections`, `FormState` da `state.ts`; `FieldError` da `validate.ts`. **Produces:**

```ts
interface Session {
  readonly state: FormState
  readonly shown: ReadonlyArray<FieldError>   // errori dello Schema visibili
  readonly isValid: boolean | undefined       // undefined: questa bozza non è stata validata
}
const Session: Schema.declare<Session>        // per il Model di Form
type Validate<T> = (draft: unknown) => Result.Result<T, ReadonlyArray<FieldError>>   // quello di makeValidator
interface Decoder<T> {
  readonly check: Validate<T>                 // al massimo una decodifica per bozza, riconosciuta per riferimento
  readonly take: Validate<T>                  // come check, ma dimentica il valore che consegna
}
const makeDecoder: <T>(validate: Validate<T>) => Decoder<T>

const startSession: (root: Node, initial?: unknown) => Session
const changeField: (root: Node, decoder: Decoder<unknown>, session: Session, path: string, value: unknown) => Session
const leaveField: (decoder: Decoder<unknown>, session: Session, path: string) => Session
const trySubmit: <T>(decoder: Decoder<T>, session: Session) =>
  { readonly session: Session; readonly value: Option.Option<T> }
const resetSession: (session: Session) => Session
const visibleErrors: (session: Session, rejected: ReadonlyArray<FieldError>) => ReadonlyArray<FieldError>
```

| Transizione | Validazione | `shown` | `isValid` |
|---|---|---|---|
| `changeField`, valore uguale | no | stessa sessione, per riferimento | invariato |
| `changeField`, `shown` vuoto | no | vuoto | `undefined` |
| `changeField`, `shown` pieno | sì | nuovi errori, solo sui path già in `shown` | esito |
| `leaveField`, campo non modificato | no | stessa sessione, per riferimento | invariato |
| `leaveField`, campo modificato | sì | nuovi errori sui path già in `shown` e su questo | esito |
| `trySubmit` fallito | sì | tutti | `false` |
| `trySubmit` riuscito | sì, con `take` | vuoto | `true` |
| `resetSession` | no | vuoto | `undefined` |

Un campo è modificato se `state.edited` contiene il suo path o un path che lo contiene (`""` compreso).

`trySubmit` fallito mette `submitted: true` ma conserva `edited`: `submit` del core, che lo svuota, serve solo quando il valore parte davvero. Il reset del form svuota `rejected`.

`makeDecoder` tiene una `WeakMap` con chiave la bozza, saltata quando la bozza non è un oggetto. Le bozze sono immutabili, quindi il riferimento è la revisione. Il valore consegnato si dimentica per due motivi: due form con lo stesso `initial` partono dalla stessa bozza e non devono ricevere lo stesso oggetto, e chi lo riceve può modificare un `Date` o cancellare un `Redacted` con `wipeUnsafe`.

- [x] Test che falliscono. `runs()` conta le chiamate al `Validate` dato a `makeDecoder`. `Pair` è `Struct({ a, b })` con `isMinLength(2)` su entrambi.

```ts
it("stays quiet until the first submit", () => {
  // due changeField su "a"
  assert.strictEqual(runs(), 0)
  assert.isUndefined(session.isValid)
})

it("shows every error on a failed submit, and only refreshes those afterwards", () => {
  // { a: "", b: "" } -> trySubmit
  assert.isTrue(Option.isNone(failed.value))
  assert.deepStrictEqual(paths(failed.session), ["a", "b"])
  assert.isTrue(failed.session.state.submitted)
  // a = "ok"                                   -> paths ["b"], isValid false
  // a = "x", di nuovo sbagliato                -> paths ["b"]: si vede al prossimo submit
  // b = "ok", con a ancora sbagliato           -> paths [],    isValid false
  // a = "xy"                                   -> nessuna decodifica in più
})

it("clears an error whose cause is another field", () => {
  // filtro sulla struct con path ["confirmation"], poi lo stesso filtro senza path: errore generale
  // cambiare `password` finché coincide       -> paths [], isValid true
})

it("checks on leaving only an edited field, and shows only its error", () => {
  assert.strictEqual(leaveField(decoder, fresh, "a"), fresh)
  // a = "x", leaveField "a"                    -> paths ["a"], b resta nascosto, submitted false
})

it("does not bring back a server error on a corrected field when the schema stops the submit", () => {
  // inviato; rejected = [{ path: "a", message: "taken" }]; a = "other"; b = "x"; trySubmit fallisce
  assert.deepStrictEqual(visibleErrors(session, rejected).map((error) => error.path), ["b"])
})

it("decodes a draft once until its value is handed out", () => {
  // submit fallito, poi di nuovo senza modifiche        -> runs() resta 1
  // ultima correzione (bozza valida), poi submit        -> nessuna decodifica in più
})

it("hands out a value only once", () => {
  // due sessioni con lo stesso `initial` completo, { born: "1815-12-10", pin: "1234" }
  // con born: DateFromString e pin: RedactedFromValue(String)
  assert.notStrictEqual(first.born, second.born)
  // Redacted.wipeUnsafe(first.pin), poi di nuovo submit della prima sessione, senza modifiche
  assert.strictEqual(Redacted.value(again.pin), "1234")
})
```

- [x] Eseguire `pnpm test test/core/session.test.ts`: fallisce perché il file non esiste.
- [x] Implementare ed esportare da `src/core/index.ts`.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(core): decide when a form validates and what it shows`.

### Task 3: `init`, `make` e `Form`

**Files:** Create `src/core/shape.ts`, `src/ui/field.ts`, `src/ui/form.ts`, `src/init.ts`, `src/index.ts`, `vitest.config.ts`. Modify `package.json`, `src/core/index.ts`. Test: `test/core/shape.types.ts`, `test/ui/form.test.ts`, `test/ui/form.types.ts`, `test/ui/form.browser.test.ts`

**Interfaces — Consumes:** Task 1 e 2, `describe`, `lookup`, `get`, `fieldLabel`, `isDirty`. **Produces:**

```ts
// src/core/shape.ts ✓
type Initial<E> = E extends Redacted.Redacted<unknown> ? E
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Initial<E[K]> }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Initial<E[K]> }
type Draft<E> = E extends number ? E | PendingNumber
  : E extends Redacted.Redacted<infer A> ? A
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Draft<E[K]> | undefined }   // una riga svuotata
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Draft<E[K]> }
type Same<A, V> = 0 extends 1 & A ? false : [A] extends [never] ? false
  : [A] extends [V] ? [V] extends [A] ? true : false : false
/** I path di `P` il cui campo contiene esattamente `V`, controllati uno per uno. `any` non conta. */
type Holds<E, P extends string, V> = P extends unknown ? Same<NonNullable<At<E, P>>, V> extends true ? P : never : never

// src/ui/field.ts
interface FieldView {
  readonly value: string                     // "" se la bozza non ha una stringa
  readonly label: string
  readonly required: boolean
  readonly errors: ReadonlyArray<string>
  readonly type: "text" | "password"         // password quando `isSecret`
}
type ReadField = (form: Shared, path: string, options?: { readonly label?: string | undefined; readonly required?: boolean | undefined }) => FieldView
const controlAttrs: (field: FieldView, ids: { readonly id: string; readonly errorId: string }, path: string) =>
  // id, name = path, type, aria-required, aria-invalid "true" e aria-describedby = errorId solo con errori
const guides: (path: string, validateOnBlur: boolean | undefined) => boolean   // true anche per un path che finisce in _tag

// src/ui/form.ts
interface Shared {                           // il valore di `shares`
  readonly state: FormState
  readonly errors: ReadonlyArray<FieldError> // visibleErrors
  readonly saving: boolean
  readonly fields: ReadonlyArray<{ readonly path: string; readonly label: string | undefined; readonly id: string }>
}
const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path, value: Schema.Unknown }, LeftField: { path }, SubmittedForm: {}, ClickedReset: {},
  Saved: { result: Schema.Unknown }, Refused: { errors }
})                                           // riceve dai lettori ChangedField e LeftField
class Rejected extends Schema.TaggedError<Rejected>()("OmegaForm.Rejected", {      // esce da src/init.ts
  errors: Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }))
}) {}
type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">
const makeForm: <const Name extends string, T, E, A = T, R = never>(name: Name, schema: Schema.Codec<T, E>,
  options: { readonly trans?: Trans | undefined; readonly i18nNamespace?: string | undefined; readonly save?: SaveWith<T, A, R> | undefined }) =>
  { readonly Form: /* headless */; readonly readField: ReadField }
type Made<Name extends string, T, E, A, R> = ReturnType<typeof makeForm<Name, T, E, A, R>>

// src/init.ts
const init: (config?: { readonly trans?: Trans }) => {
  readonly make: (name, schema: Schema.Codec<T, E>, options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> }) => { readonly Form }
}
```

Props di `Form`: `initial?: Initial<E>`, nient'altro. Evento: `Submitted: { value: A }`, emesso quando è tutto finito: senza `save` subito, con il valore decodificato; con `save` dopo il successo, con il suo risultato. Un solo evento, perché `onEmit` pretende un gestore per ognuno. Il Model è `{ session, saving, outdated, rejected }`. `restore: false`. ✓

Parti: `root` (`<form>`), `submit` (`<button type="submit">`, con `data-loading` durante il salvataggio e mai `disabled`), `reset` (`<button type="button">`), `field(path, { validateOnBlur? })`, `values: Draft<E>`, `isDirty`, `isValid`, `submitted`, `saving: boolean`. `field` restituisce `FieldView` più `id`, `errorId` e la parte `input`; il suo path è `P & Holds<E, P, string>` con `const P extends Path<E>`.

Dettagli che firma e test non dicono:

- `Schema.declare((_): _ is Initial<E> => true)` dà a `initial` il suo tipo senza un secondo schema.
- Quando `trySubmit` lascia `isValid` falso, `update` lancia `FormFocusInvalid.make({ ref: Root })` di `effect/ui/kit`, con un `Html.ref` messo da `root`. Aspetta il render che scrive `aria-invalid`.
- `save` si lancia con `Command.match`, che manda `Saved` o `Refused`. Finché `saving` è vero gli input di `field` e di `Input` sono `disabled` e `SubmittedForm` non fa nulla. Vale anche dopo un reset: `outdated` ricorda che un rifiuto va ignorato. `save` parte solo dopo che il pulsante ha preso il focus (`ShownSaving`), così anche un rifiuto immediato trova il focus al posto giusto.
- Un submit valido svuota `rejected`. `Refused` lo riempie, tranne dopo un reset. ✓
- Il browser toglie il focus a un campo che si disabilita. Quando parte `save`, dopo il render, se il focus era in un campo del form o è andato perso passa al pulsante `submit`. Con `Refused`, se il focus è ancora sul pulsante o è andato perso, va al primo campo errato con `FormFocusInvalid`. Se la persona si è spostata, anche solo su Reset, il focus non si tocca. ✓
- Il gestore di `blur` si aggiunge solo quando `guides` è vero, così gli altri campi non mandano messaggi.

`vitest.config.ts` ✓:

```ts
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: ["test/**/*.test.ts"], exclude: ["test/**/*.browser.test.ts"] } },
      {
        test: {
          name: "browser",
          include: ["test/**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [{ browser: "chromium" }]
          }
        }
      }
    ]
  }
})
```

- [x] Aggiungere `@vitest/browser-playwright` 5.1.2 e `playwright` 1.65.2, creare `vitest.config.ts` ed eseguire `pnpm exec playwright install chromium`. `pnpm test` resta verde.
- [x] Test di tipo che falliscono. In `shape.types.ts`: `{ address: {}, rows: [{ text: "x" }, {}] }` è un `Initial`; `{ age: "3" }` e `{ rows: [{ nope: 1 }] }` no; `Draft` accetta un `PendingNumber` dove c'è un numero; uno Schema ricorsivo compila; `Holds<User, P, string>` è `P` per `string`, `string | null`, opzionale e `address.city`, ed è `never` per numero, `"a" | "b"`, `Redacted`, struct, `unknown` e `any`; per `"name" | "country"`, con `country: "IT" | "DE"`, è solo `"name"`; `Draft<{ rows: ReadonlyArray<string> }>["rows"]` ha righe `string | undefined`. In `form.types.ts`: `props` si può omettere; `initial: { name: 3 }`, `form.field("age")` e `form.field(mixed)` con `mixed: "name" | "country"` non compilano; `value` di `Submitted` è il tipo decodificato (`birthday: Date`), e con `save` è il tipo del suo successo. Non compilano una `save` che fallisce con un errore diverso da `Rejected`, né montare il form senza il layer del suo comando. ✓
- [x] Test che falliscono in `form.test.ts`, con `HtmlPlay` e i campi disegnati da `form.field`. Un `<output>` mostra `` `${form.isValid} ${form.isDirty} ${form.submitted}` ``.

| Test | Da | Asserzioni |
|---|---|---|
| `shows what is typed` | `InputReactivity` | `type(name, "hello")` → `<span>` con `form.field("name").value` è `hello` e l'input ha valore `hello` |
| `emits the decoded value once` | `SubmitEffect` | `FiniteFromString` con `"42"` → `emitted` è esattamente `[Saved({ n: 42 })]` |
| `keeps the draft and names the error when it does not decode` | | nessun evento; testo invariato; `aria-invalid="true"`; `aria-describedby` uguale a `errorId`; output `false true true`; focus e blur sul campo lasciano il messaggio |
| `decodes once per draft, whoever reads it` | | un filtro che dà sempre `true` conta i valori diversi da `""` (quello vuoto lo prova già `describe`); `form.isValid` e `form.values` sono letti dalla `view`. Scrivere prima del submit: 0; submit fermato da un altro campo: 1; correzione di quel campo: 2; submit subito dopo: ancora 2 |
| `revalidates after a failed submit` | `SubmitErrorClear` | submit con `a` e `b` vuoti; `a = "ok"` → `a` senza `aria-invalid` (`toHaveAttribute("aria-invalid", false)`), output `false true true`; `b = "ok"` → `true true true` |
| `checks on blur only a field that drives the UI` | | con `validateOnBlur`: focus e blur senza modifiche → `undefined false false`; `"x"` e blur → errore su `a`, nessuno su `b`, output `false true false`. Senza l'opzione: nessun errore |
| `does not send twice while it is saving` ✓ | `SubmitEffect` | `save` ferma su un `Deferred`: due `submit` → una chiamata e nessun evento; input disabilitati; pulsante con `data-loading` e senza `disabled`; al successo → un solo `Submitted` con il risultato, input attivi, niente `data-loading` |
| `never shows a secret` | | `form.field` su `RedactedFromValue(String)`, `card.pin` e "vuoto oppure password" → `type="password"` |
| `resets to the initial values` | | dopo modifiche ed errori: valori iniziali, nessun `aria-invalid`, output `undefined false false` |
| `starts over with a new key, not with a new initial` | | cambiare solo `initial` lascia la bozza; cambiare anche `key` riparte dal nuovo |
| `shows a server error until its field changes` | | rifiuto su `a`: resta se cambia `b`, sparisce se cambia `a` |
| `clears server errors while it saves` ✓ | | rifiuto su `a`. Submit fermato dallo Schema: l'errore resta. Submit valido: nessun errore durante il salvataggio. Lo stesso identico rifiuto: l'errore ricompare. Rifiuto dopo un reset: nessun errore |

- [x] Test che fallisce in `form.browser.test.ts`, con `BrowserHost.mountEffect` in uno `Scope` chiuso alla fine: Invio nel primo campo invia; con `b` e `c` sbagliati il focus va su `b` e `toHaveAccessibleDescription` trova il suo messaggio; corretti entrambi, Invio emette `Submitted`. ✓
- [x] Test che fallisce in `form.browser.test.ts` sul salvataggio: Invio in `a` con la bozza valida → `a` disabilitato, focus sul pulsante, che resta attivo; Invio e Spazio sul pulsante non inviano di nuovo; rifiuto su `b` → focus su `b`; rifiuto generale → focus ancora sul pulsante; con il focus spostato fuori dal form durante il salvataggio, il rifiuto non lo tocca. ✓
- [x] Eseguire `pnpm check` e `pnpm test`: falliscono per i moduli mancanti.
- [x] Implementare.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, spuntare in `TODO.md` le voci coperte, commit `feat(ui): add init, make and the headless form`.

### Task 4: `Input`

**Files:** Create `src/ui/input.ts`. Modify `src/init.ts`. Test: `test/ui/input.test.ts`, `test/ui/input.types.ts`

**Interfaces — Consumes:** `Made`, `FormMessage`, `controlAttrs`, `guides`, `Holds`. **Produces:**

```ts
interface InputOptions { readonly label?: string; readonly required?: boolean; readonly validateOnBlur?: boolean }
const makeInput: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>) =>
  <M, const P extends Path<E>>(h: Html.H<M>, path: P & Holds<E, P, string>, options?: InputOptions) => /* figlio con key = path */
```

Il componente si chiama `` `${name}Input` `` e riporta al form `{ path, label, id }`, con `label` solo se esplicita. Disegna un contenitore con `<label for>`, il controllo e, con un errore, il primo messaggio in un elemento con `id` uguale a `aria-describedby`. Un campo obbligatorio aggiunge alla label ` *` in uno `<span aria-hidden="true">`, come oggi.

- [x] Test di tipo che falliscono: `"name"`, `"address.city"`, `` `rows.${number}.text` `` e `"nick"` annullabile compilano. Non compilano un numero, dei `Literals`, `any`, una struct, una variabile `"name" | "country"`, `"nope"`, `"rows.first.text"` e una tupla letta alla riga sbagliata, il cui `At` è `never`. Un `Input` senza il suo `Form`, o nel `Form` di un altro Schema, non si monta, come in `test/foundation/generatedForm.types.ts`. ✓
- [x] Test che falliscono in `input.test.ts`:

| Test | Asserzioni |
|---|---|
| `is named by its visible label` | `textbox` con nome `Name` per un campo obbligatorio, quindi senza asterisco; con `label: "Born"` il nome è `Born`; `aria-required="true"` solo se obbligatorio o con `required: true` |
| `links its first error` | due errori sullo stesso campo: si vede il primo, dentro l'elemento indicato da `aria-describedby` |
| `empties a nullable field to null` | `NullOr(String)` scritto e poi svuotato → `Submitted` con `null` |
| `reads a row that already exists` | da `IndexedInputErrors`: `rows.0.text` con `initial` mostra `existing` |
| `hides what is typed into a secret` | gli stessi tre segreti del Task 3 → `type="password"`; il valore emesso è un `Redacted` |
| `checks on blur only when asked` | come nel Task 3, con `validateOnBlur: true` |
| `keeps two forms on one page apart` | scrivere in uno lascia vuoto l'altro |

- [x] Eseguire i test: falliscono per `Input` mancante.
- [x] Implementare e aggiungere `Input` a quello che restituisce `make`.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, spuntare in `TODO.md`, commit `feat(ui): add the text input`.

### Task 5: `Errors` e `Status`

**Files:** Create `src/ui/errors.ts`, `src/ui/status.ts`. Modify `src/init.ts`, `TODO.md`. Test: `test/ui/errors.test.ts`, `test/ui/form.browser.test.ts`

**Interfaces — Consumes:** `Made`, con `Shared.errors` e `Shared.fields`. **Produces:**

```ts
const makeErrors: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>, trans?: Trans) =>
  <M>(h: Html.H<M>) => /* figlio */
const makeStatus: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>, trans?: Trans) =>
  <M>(h: Html.H<M>) => /* figlio */
const FocusControl: Command con args { ref: Renderer.Ref, id: string }   // sul modello di FormFocusInvalid
```

Disegna sempre un `<div role="alert" aria-live="polite">`, vuoto quando non ci sono errori, così i lettori di schermo annunciano ciò che vi compare. Con errori, nell'ordine: il titolo `trans("form.includes_error")`, predefinito `The form includes errors`; gli errori generali; una voce per path, con label e primo messaggio. La label è un `<button type="button">` se un `Input` montato riporta quel path, altrimenti testo. Vale anche per i campi disegnati con `form.field`, che non si registrano: vedi i limiti noti.

`Status` disegna sempre un `<p role="status">`: vuoto, oppure con `trans("form.saving")`, predefinito `Saving…`, durante il salvataggio. Serve perché i lettori di schermo non annunciano in modo affidabile il cambio di stato del pulsante. ✓

`FocusControl` cerca l'`id` da `getRootNode()` dell'elemento riferito, così funziona anche in uno shadow root, e non fa nulla dove non c'è un DOM, come in `TestHost`.

- [x] Test che falliscono in `errors.test.ts`:

| Test | Da | Asserzioni |
|---|---|---|
| `lists a field nobody draws` | `UnregisteredFieldError` | solo `a` disegnato e valido, `b` sbagliato → il riepilogo contiene `B` e il suo messaggio, senza pulsante |
| `shows a general error and clears it after correction` | `GeneralErrors` | filtro sulla struct con testo `Passwörter stimmen nicht überein` → nel riepilogo; corretta `confirmation`, il riepilogo è vuoto già prima di un nuovo submit |
| `names one entry per indexed field`, con indice 0 e 13 | `IndexedInputErrors` | una voce `Row text` con pulsante; tolto l'`Input`, una voce `Text` senza pulsante |
| `leaves the field its own name` | | con il riepilogo aperto, `textbox` con nome `Row text` si trova ancora ✓ |
| `merges the schema's and the server's error on one field` | | una sola voce, con il messaggio dello Schema |
| `says that it is saving` | | `status` presente e vuoto, `Saving…` durante il salvataggio, vuoto dopo; con `trans` su `form.saving` il testo cambia |
| `translates its title and labels` | | `trans` su `form.includes_error` e `user.fields.b` con `i18nNamespace: "user"` |

- [x] Test che fallisce in `form.browser.test.ts`: dopo un submit fallito, premere nel riepilogo il pulsante del secondo campo errato ci porta il focus. ✓
- [x] Eseguire i test: falliscono per `Errors` e `Status` mancanti.
- [x] Implementare e aggiungere `Errors` e `Status` a quello che restituisce `make`.
- [x] Aggiornare `TODO.md`: fase 2 fatta, con i test Vue tradotti; prossimo passo la fase 3; tra i comandi, `pnpm exec playwright install chromium` la prima volta; `errors` di `init` tra le voci della fase 4; tolti i minori risolti nel Task 1 (path e label del `_tag`); aggiunti i limiti qui sotto.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(ui): add the error summary and the saving status`.

## Limiti noti, da portare nel TODO

- Effect esegue un filtro sull'intera struct solo quando tutti i campi sono validi. Se due password diverse sono già segnalate e si rende troppo corta la prima, il messaggio sulla differenza sparisce e torna al submit successivo.
- Effect UI ferma un comando quando sparisce il componente che lo ha lanciato: se si chiude la pagina o cambia `key` durante il salvataggio, `save` viene interrotta. In Vue proseguiva. Chi ne ha bisogno non passa `save` e salva da un componente che resta, con `Submitted`. ✓
- `save` sta a livello di modulo e non vede le props di chi usa il form. Un `id` si mette nello Schema e in `initial`, senza disegnarlo.
- Chi disegna il pulsante senza la parte `submit` perde il focus dopo Invio.
- `form.field` è calcolato durante il disegno e non può registrare il campo. Nel riepilogo quel campo compare come testo, senza pulsante; il focus dopo un submit fallito arriva comunque al primo campo errato.
- Un errore generale del server non sposta il focus: lo annuncia il riepilogo.
- Con un segreto nello Schema, la bozza in chiaro finisce ancora nello stato mandato dal server: `restore: false` non basta. Resta nella fase 7, prima di qualsiasi uscita.
- Ogni modifica ridisegna tutti gli `Input`: è la misura della fase 3.
