# OmegaForm su Effect UI: a che punto siamo

Aggiornato il 2026-12-18. Le [regole UX](README.md#ux-principles) guidano le scelte del [design](docs/superpowers/specs/2026-12-16-omegaform-effect-ui-design.md). Qui c'è solo lo stato.

**Adesso:** la fase 2 è su `main` (2026-12-18): `init`, `make`, `Form` con il salvataggio, `Input` di testo, `Errors` e `Status`.
**Prossimo passo:** la fase 3, prestazioni.

## Da dove riprendere

- Tutti i task del core sono su `main`. Per verificare il branch corrente eseguire `pnpm verify`.
- L'API pubblica del core sta in `src/core/index.ts`.
- Review del branch `core`, 2026-12-17: revisore finale (5 correzioni, più `__proto__`); Codex (15 rilievi, 11 corretti, 2 ritirati dopo la decisione 6; F12 e F14a respinti, Codex non li ha visti); Poteto (PASS WITH FOLLOW UPS); chicazzotelhachiesto (tolte 6 aggiunte nate dai rilievi di Codex). Log di Codex: `/tmp/codex-review-chat-1797530007-66178.md`.
- Review del branch `feat/form-minimo`, 2026-12-18: Codex, 3 scambi, 10 rilievi: 6 corretti, 1 ritirato (F2), 1 corretto in parte (F7, vedi i limiti della fase 2), 2 sui segreti (F1 e F10) caduti con la decisione 6. Log: `/tmp/codex-review-chat-1797615169-30484.md`.
- Nessuna decisione aperta blocca il core. La 2 serve prima della fase 4, la 5 prima della fase 5.

| Fase | Cosa consegna | Stato |
|---|---|---|
| 0. Base | Progetto, vincoli, prova che l'architettura regge | ✅ fatta |
| 1. Core | Dallo Schema a metadati, bozza, errori e label, senza UI | ✅ fatta, con review finale, Codex, Poteto e chicazzotelhachiesto |
| 2. Form minimo | `init`, `make`, `Form`, `Input` di testo, `Errors`, `Status` | ✅ fatta |
| 3. Prestazioni | Benchmark con 100 campi e scelta su come condividere lo stato | ⬜ |
| 4. Input | Tutti i renderer di default, registro, cornice, CSS | ⬜ |
| 5. Array e union | Righe con chiavi stabili, cambio di ramo | ⬜ |
| 6. AutoGen | Form intero dallo Schema | ⬜ |
| 7. JSDoc, lint e skill | JSDoc sull'API pubblica, plugin oxlint, micro-skill | ⬜ |
| 8. Uscita | Esempio, documentazione, pacchetto | ⬜ |

Comandi: `pnpm verify` fa tutto, `pnpm check` controlla i tipi, `pnpm lint` lancia oxlint (regole di effect-app, regole Effect di `@effect/tsgo`, formatting con `@stylistic`), `pnpm lint-fix` corregge quello che può, `pnpm test` lancia i test, in Node e in Chromium: la prima volta serve `pnpm exec playwright install chromium`. `pnpm lint:anti-slop` resta fuori da `verify`, come in dataduck, e oggi passa pulito. Le quattro regole su `unknown` sono spente in `src/core`, che lavora sulla bozza non ancora decodificata: il perché sta in `.oxlintrc.anti-slop.json`.

## Decisioni aperte

- [x] **1. Codice da riusare.** Il 2026-12-17 Davide ha dato l'ok ad adattare il codice di `@effect-app/vue-components`. Questo progetto è MIT. `vue-components` non dichiara una licenza, mentre quasi tutti gli altri pacchetti di effect-app sono MIT: da confermare con effect-app.
- [ ] **2. Campo numerico.** *Blocca `number` nella fase 4.* Il design vuole che `-` resti visibile dopo un submit fallito. Il `NumberField` del kit non emette il testo incompleto e lo scarta quando il campo perde il focus. Proposta: un `<input inputmode="decimal">` nostro con lettura del numero secondo la lingua.
- [x] **3. Remoto git.** Il remoto è [MakhBeth/omegaform](https://github.com/MakhBeth/omegaform), pubblico. CI e pubblicazione di Storybook in `.github/workflows/ci.yml`.
- [ ] **4. Funzioni di oggi che il design non cita.** Per ognuna: dentro la v1, dopo, o mai.
  - [ ] attributi HTML aggiuntivi sull'input, tra cui `placeholder` e classe
  - [ ] pulsante per svuotare una select (`clearable`)
  - [ ] submit da codice (`handleSubmit`, `handleSubmitEffect` con `checkErrors`)
  - [ ] `clear()`, che svuota tutti i campi, diverso da `reset`
  - [ ] disegno personalizzato di un singolo campo dentro `AutoGen`
  - [ ] label personalizzata su un singolo `Input`
  - [ ] tornare a "nessuna scelta" in una tagged union annullabile, che oggi porta il valore a `null`. Il core lo sa già fare: svuotare `_tag` svuota la union intera
  - [ ] riepilogo errori senza dettagli (`hideErrorDetails`)
- [ ] **5. Campo con lo stesso nome in due rami.** Al cambio di `_tag` i valori già presenti restano, come vuole il design. Se lo stesso nome ha tipi diversi nei due rami, per esempio una struct in uno e una stringa nell'altro, resta il valore vecchio e la decodifica fallisce finché non lo si cambia. Proposta: al cambio di ramo, dare il valore iniziale ai campi il cui nodo cambia tipo.
- [x] **6. Segreti nella bozza.** Il 2026-12-17 Davide ha deciso che nella bozza i segreti stanno in chiaro, come il resto del form. Il `Redacted` nasce alla decodifica, e i messaggi d'errore continuano a non mostrare il valore. Il 2026-12-18 ha aggiunto che ciò che arriva al frontend non è segreto: un campo `Redacted` si mostra come testo normale e nessuna review deve chiedere di nasconderlo.

## Cosa sappiamo già

| Verifica su `effect` 4.2.1 | Esito |
|---|---|
| Un `Form` generato da uno Schema generico compila con `strict` ed `exactOptionalPropertyTypes` | ✅ |
| `Input` scrive nel `Form`, il submit emette il valore decodificato (stringa → `Date`) | ✅ |
| Una bozza non valida non emette nulla e resta com'è | ✅ |
| Due form nella stessa pagina restano separati | ✅ |
| Un `Input` senza il suo `Form`, o nel `Form` di un altro Schema, non compila | ✅ |
| **Una modifica ridisegna solo il campo toccato** | ❌ con 100 campi ha rieseguito 100 view |

L'ultima riga conferma il rischio n. 1 del design. La prova era usa e getta, con l'host di test e non in un browser: dice quante view girano, non quanto costano. La misura vera è la fase 3.

## Fase 0. Base

- [x] Progetto TypeScript con `effect` bloccato a `4.2.1`, unica dipendenza runtime
- [x] `strict` ed `exactOptionalPropertyTypes` attivi
- [x] Prove dell'architettura come test: [comportamento](test/foundation/generatedForm.test.ts) e [tipi](test/foundation/generatedForm.types.ts)
- [x] Repository git locale
- [x] CI che esegue `pnpm verify` (decisione 3)

## Fase 1. Core

Nessun import da `effect/ui`. Ogni voce arriva con i suoi test. Dettagli nel [piano](docs/superpowers/plans/2026-12-17-core.md).

- [x] `path`: tipi `Path` e `At`, `has`, `get`, `set`, `remove`, fino a 6 segmenti
- [x] `meta`: tipo del campo, `required`, limiti, opzioni dei `Literals`
- [x] `meta`: albero di nodi, quindi due union con gli stessi tag non si mescolano più
- [x] `draft`: default, struct annullabili, `PendingNumber`, preparazione del candidato
- [x] `draft`: campo svuotato → `null`, `undefined`, chiave assente o valore vuoto
- [x] `meta`: `secret` al posto di `redacted`, con `wrapped` e `label`
- [x] `validate`: valore decodificato oppure errori per path, con le chiavi di traduzione attuali
- [x] `validate`: messaggi delle select senza ricostruire i nodi dell'AST
- [x] `label`: le cinque regole in ordine, indici tolti dalle chiavi
- [x] `state`: `change`, `submit`, `reset`, righe, `isDirty`, errori del server nascosti dopo una modifica
- [x] `Redacted`: accettare la stringa digitata (bozza)
- [x] `Redacted`: decodificarla con i messaggi giusti

Test Vue già tradotti: `Meta`, `OptionalKey`, `EmailFormatDetection`, `TaggedUnionNested`, `TaggedUnionRequired`, `TaggedUnionRoot`, `Defaults` (tranne `defaultValuesPriority`), `Defaults.values`, `NullableFieldInitialization`, `NullableNestedStructValidation`, `EmptyStringValidation`, `TransformationSchema`, `RedactedMeta`, `DecodeTransformFallback`, `TransformedStruct`, `DateValidation`, `CustomFilterFieldSchema`, `SelectMultipleLocalization`.

Nessun test del core resta da tradurre. `DefaultValuesPriority` prova solo `deepMerge` di TanStack e resta fuori, come le opzioni `defaultValuesPriority` di `Defaults`.

Minori rimandati dalle review del core, da riprendere quando servono:

- Un'annotazione scritta prima di `.check()` si perde: `String.annotate({ title }).check(...)` non dà la label, `format: "email"` prima del check non dà il messaggio sull'email. È in `meta`.
- Una union che fallisce dà un messaggio per membro, anche uguali sullo stesso path.
- Un numero a metà in un campo `optional` o `NullOr` dà "The entered value is not valid" invece di "Expected a number, actual -". `NullOr(Literals)` perde l'elenco delle opzioni.
- `clear` su un campo già vuoto dentro una struct `null` crea la struct, con errori sui fratelli obbligatori.
- `readable("URL")` dà `U R L`.
- Un controllo senza testo perde la descrizione `expected` di Effect, che potrebbe diventare un parametro di `validation.not_a_valid`.
- Un default parziale del costruttore si ignora, invece di completarlo con i default annidati come fa `make`.
- Una union mista come `Union([Redacted(String), Int])` è descritta dal primo membro: un `3` viene chiuso in un `Redacted` e non si decodifica. Allo stesso modo `Union([Literal(""), Password])` parte come una select senza valore, e un campo lasciato vuoto dà "The field cannot be empty". Con `Password` per primo va bene.
- `validatorFor` usa `decodeUnknownResult`: uno Schema con un controllo asincrono (fuori dalla v1) fa lanciare il validatore invece di dare un errore. `decodeUnknownExit` lo terrebbe in un `Exit`, ma va deciso quale errore mostrare.

Differenze volute rispetto a oggi:

- `DateFromString` è riconosciuto come data; oggi risulta una stringa.
- Una stringa è obbligatoria quando lo Schema rifiuta il campo vuoto, quindi anche con un pattern, un UUID o un filtro; oggi conta solo `minLength`.
- Un `Redacted` che contiene una struct, un array o una union di struct è un valore unico, senza campi dentro.
- Una data è obbligatoria anche se codificata come stringa.
- I campi dentro `optionalKey(Struct)` restano obbligatori secondo il loro tipo, come già succede con `optional` e `NullOr`.
- Con più controlli sullo stesso campo vale il limite più stretto; oggi vince l'ultimo scritto.
- Una union parte con i campi di un solo ramo; oggi li riceve tutti.
- Un default del costruttore entra nella bozza codificato: `FiniteFromString` con `1000` dà `"1000"`, oggi `1000`.
- Svuotare un numero, una data, una select o un campo `optional` toglie la chiave, così la bozza torna uguale a quella di partenza. Oggi un campo `optional` diventa `undefined`. Un `optionalKey(NullOr(...))` diventa invece `null`, perché lì `null` chiede di cancellare il valore e la chiave assente no. Una riga di un array diventa `undefined`, per non spostare le righe dopo.
- Un array senza righe fisse parte da `[]` e svuotato torna `[]`, anche una select multipla. Oggi resta assente e il form non si invia finché non si aggiunge una riga.
- Scrivere tutta insieme una struct, una riga o una lista la completa come all'avvio.
- Un errore su un segreto non mostra il valore: `Expected an integer, actual <redacted>`. Oggi il numero digitato compare nel messaggio.
- Cambiare o svuotare il `_tag` di una union conta come modifica di tutta la union: gli errori del server sui suoi campi spariscono fino al submit successivo.
- Riscrivere lo stesso valore, anche in un segreto, o svuotare un campo già vuoto non conta come modifica.
- Un controllo scritto a mano senza testo dà `validation.not_a_valid`. Oggi esce l'inglese di Effect, per esempio `Expected a string matching the pattern @`.
- Una select senza valore dà `validation.empty`; con un valore fuori elenco, anche `undefined`, dà l'elenco delle opzioni come oggi.
- `isBetweenLength` dà i messaggi di lunghezza minima e massima; oggi esce l'inglese di Effect.
- Un'email si riconosce dal `format: "email"` scritto sul valore, sulla chiave o sulla union, come fa già `meta`. Oggi serve `S.Email` di effect-app.
- Un errore dentro un segreto esce sul path del segreto, anche quando il segreto contiene una struct.
- `reset` dà nuove chiavi alle righe di partenza e toglie il segno del submit.
- La label di riserva usa l'ultimo nome del path senza indici: `address.city` dà `City`, `users.0.name` dà `Name`, `tags.2` dà `Tags`. Oggi `Address.city`.
- Un default di decodifica entra come lo ricodifica lo Schema: `withDecodingDefault("2024-01-01")` su `DateFromString` dà `"2024-01-01T00:00:00.000Z"`.
- Gli Schemi ricorsivi funzionano.

## Fase 2. Form minimo

Dettagli nel [piano](docs/superpowers/plans/2026-12-18-form-minimo.md).

- [x] `OmegaForm.init` e `omega.make`
- [x] `Form`: `root`, `field`, `submit`, `reset`, `values`, `isDirty`, `isValid`, `submitted`
- [x] Prop `initial` e salvataggio con `save` in `make`, che può fallire con `Rejected`. Durante il salvataggio: input disabilitati, pulsante in caricamento ma raggiungibile, stato annunciato da `Status`, focus mai perso
- [x] `Input` con il solo renderer di testo e path controllati dal compilatore, rifiutando quelli il cui `At` è `never`
- [x] `Errors`: campi disegnati, campi non disegnati, errori generali
- [x] Validare al submit. Nessuna validazione al focus o alla prima digitazione, anche con un lettore di `isValid`. Il focus conserva il messaggio
- [x] Dopo un errore dello Schema, rivalidare al cambio di valore finché restano errori visibili. Aggiornare solo i messaggi già mostrati, inclusi quelli che dipendono da altri campi. Al massimo una decodifica completa per revisione
- [x] Nascondere gli errori del server alla modifica del valore interessato. Al reset ripristinare i valori iniziali e azzerare errori e tentativi di invio
- [x] Al blur validare solo un campo modificato che guida la UI, per esempio un filtro o un ramo. Evitare errori sugli altri campi
- [x] Collegare la label visibile e l'errore testuale al controllo. Provare il submit con Invio e il focus sul primo campo errato

Test Vue già tradotti: `SubmitErrorClear`, `UnregisteredFieldError`, `GeneralErrors`, `IndexedInputErrors`, `InputReactivity`. Di `SubmitEffect` la consegna del valore decodificato e il salvataggio in corso, salvo la decisione 4.

Limiti noti:

- Effect esegue un filtro sull'intera struct solo quando tutti i campi sono validi. Se due password diverse sono già segnalate e si rende troppo corta la prima, il messaggio sulla differenza sparisce e torna al submit successivo.
- Effect UI ferma un comando quando sparisce il componente che lo ha lanciato: se si chiude la pagina o cambia `key` durante il salvataggio, `save` viene interrotta. In Vue proseguiva. Chi ne ha bisogno non passa `save` e salva da un componente che resta, con `Submitted`.
- `save` sta a livello di modulo e non vede le props di chi usa il form. Un `id` si mette nello Schema e in `initial`, senza disegnarlo.
- `save` deve finire con un successo o con `Rejected`. Se viene interrotta senza risposta, il form resta in salvataggio: Effect UI non segnala le interruzioni di un comando. Un timeout va trasformato in `Rejected`.
- `form.values` può mancare, senza che il tipo lo dica, quando la radice è un tipo opaco fatto con `Schema.declare`. Un form così non ha campi da disegnare.
- Un campo chiamato `contains` fa crashare Effect UI 4.2.1 quando il form sparisce (`node.contains is not a function`). Da segnalare a Effect.
- Chi disegna il pulsante senza la parte `submit` perde il focus dopo Invio.
- `form.field` è calcolato durante il disegno e non può registrare il campo. Nel riepilogo quel campo compare come testo, senza pulsante; il focus dopo un submit fallito arriva comunque al primo campo errato.
- Un errore generale del server non sposta il focus: lo annuncia il riepilogo.
- Ogni modifica ridisegna tutti gli `Input`: è la misura della fase 3.

## Fase 3. Prestazioni

Prima di scrivere gli altri renderer.

- [ ] Benchmark in browser come da [design](docs/superpowers/specs/2026-12-16-omegaform-effect-ui-design.md#benchmark-iniziale-con-100-campi), con i risultati salvati nel repository
- [ ] Provare a ridisegnare solo i campi cambiati. Prima pista: un valore condiviso per campo, come fa `UiAtom.family` con `select`
- [ ] Coprire l'errore che dipende da un altro campo
- [ ] Fissare la soglia di latenza sui dati raccolti

## Fase 4. Input

- [ ] Registro: `renderer<V>`, tipi nuovi e sostituzione di quelli predefiniti. `init` riceve `inputs`, `frame` ed `errors`
- [ ] Compatibilità tra campo e renderer, con i casi `@ts-expect-error` del design
- [ ] `string`, `email`, `date`, `password`, `text`, `unknown`
- [ ] `tel`, `url`, `color`, `time`, `search`, `range`, `radio`
- [ ] `number` (decisione 2) accetta `.` e `,` e conserva il testo anche al blur e al submit fallito. Evitare formattazione forzata e blocchi durante la digitazione
- [ ] Checkbox per `boolean`. Riservare `switch` a effetti immediati e percepibili
- [ ] `select`, `multiple`, `autocomplete`, `autocompletemultiple`, con opzioni ricavate dallo Schema
- [ ] Tipo sconosciuto: input di testo e avviso in console
- [ ] `frame` sostituibile e `omega.css` opzionale
- [ ] Stati iniziale, hover, focus, compilato ed errore distinguibili. Verificare `aria-invalid`, `aria-describedby` e focus visibile su ogni elemento interattivo con la sola tastiera
- [ ] Invio inserisce una nuova riga nella textarea e lascia confermare composizione e suggerimenti senza inviare il form
- [ ] Token HTML `autocomplete` quando applicabile. Default configurabili per campo con `autocapitalize="none"`, `autocorrect="off"` e `spellcheck="false"`

Test da tradurre: `InputRegistry`, `InputAttributes`, `DecimalSeparatorInput`, `createUseFormWithCustomInput`.

## Fase 5. Array e union

- [ ] `array(path)`: `rows`, `add`, `remove`, con chiavi stabili
- [ ] Togliere una riga non sposta lo stato locale di un renderer sulla riga accanto
- [ ] `tag(path)` e cambio di ramo, con i valori del ramo precedente conservati
- [ ] Union alla radice, annidate e annullabili

Test da tradurre: `TaggedUnionBehavior`, `IntersectionError`, `TaggedUnionLegacyWarning`.

## Fase 6. AutoGen

- [ ] `pick`, `omit`, `order`, `sort`, `filterMap`, `labelMap`
- [ ] Array con aggiungi e rimuovi, union con select del tag
- [ ] Stessa regola delle label di `Input`

Test da tradurre: `OmegaAutoGen`.

## Fase 7. JSDoc, lint e skill

- [ ] JSDoc sull'API pubblica (`init`, `make`, `Form`, `Input`, `Errors`, `Status`, `AutoGen`, `Rejected`, `renderer` e parti del form) così ogni agente e IDE vede contratti e limiti direttamente dai tipi
- [ ] Plugin oxlint nel pacchetto (`omegaform/oxlint`) per le regole strutturali verificabili sull'AST, con messaggi che guidano al fix:
  - `no-make-in-view` (`make` solo a livello di modulo), `no-disabled-submit` (mai `.disabled(...)` su `form.submit`), `require-root-part` (`form.root` obbligatorio), `errors-before-buttons` (`Errors(h)` subito prima dei pulsanti), `require-status-with-save` (`Status(h)` quando c'è `save`), `annotate-after-check` (`.annotate` dopo `.check`), `no-blur-validation-everywhere` (`validateOnBlur` solo su campi che guidano altra UI)
  - alberi decisionali verificabili staticamente (warn, se l'utente non chiede altro): `no-errors-on-small-form` (omettere `Errors(h)` sotto i 3 campi, tenendo conto di eventuali errori generali di `save`), `prefer-select-for-many-options` (preferire `select` quando le opzioni visibili sono più di 3) e altri da aggiungere via via
- [ ] Micro-skill per agenti nel pacchetto (`skills/omegaform/SKILL.md`, 30–40 righe):
  - un esempio canonico completo con `save` e `OmegaForm.Rejected` per partire al primo colpo senza leggere `node_modules`
  - solo ciò che né TypeScript né oxlint possono verificare: cambiare `key` su `Form` per ricaricare `initial`, `save` che termina sempre in successo o `Rejected` (timeout inclusi, `path: ""` per errori generali), niente form disabilitati in sola lettura, `checkbox` vs `switch` (effetto salvato vs immediato), step di review nei multi-step, convenzioni i18n (`trans`), contratto dei renderer custom (`frame`, `pendingNumber`) e alberi decisionali non rilevabili via AST (es. union discriminate definite in altri file con > 3 rami → `select`)

## Fase 8. Uscita

- [ ] Pagina di esempio con un form completo
- [ ] Catalogo dei componenti su [GitHub Pages](https://makhbeth.github.io/omegaform/) con Storybook, tramite `@makhbeth/storybook-effect-ui`: fork in `~/Projects/storybook-effect-ui` e su [GitHub](https://github.com/MakhBeth/storybook-effect-ui) (2026-12-18), con storie dai `Case`; la 0.2.0 è su npm. Pubblicazione automatica da `main` attiva in CI. Storie: il README e il form (`stories/form`, un file intero per storia, mostrato nel pannello Code: pronto, con errori, in salvataggio, rifiutato, tradotto)
- [x] [Regole UX nel README](README.md#ux-principles)
- [ ] Guida rapida nel README. Per i form a più passi documentare il riepilogo obbligatorio con modifica prima della conferma
- [ ] Nome del pacchetto, build, pubblicazione

## Dopo la v1

- Persistenza (local, session, querystring). Attenzione: oggi `banKeys` sembra invertita.
- Blocco dell'uscita con modifiche non salvate.
- Controlli asincroni per campo.

Restano fuori con loro i test `WithDefaultConstructorPersistency` e `DialogBlockingI18n`.
