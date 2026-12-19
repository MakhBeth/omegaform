# OmegaForm su Effect UI: design

Design del 2026-12-16, aggiornato il 2026-12-18 con le [regole UX di OmegaForm](../../../README.md#ux-principles). Lo [stato dei lavori](../../../TODO.md) distingue il core già disponibile dai renderer ancora da implementare.

## Intento

OmegaForm parte da uno Schema di Effect e produce un form: riconosce il tipo di ogni campo, sceglie l'input, ricava label ed errori, consegna il valore decodificato. Oggi vive in [`effect-app/libs/packages/vue-components`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/) e dipende da Vue, Vuetify, TanStack Form ed effect-app.

Lo si riscrive come progetto indipendente la cui unica dipendenza è `effect`, usando Effect UI (`effect/ui`) per il rendering.

**Obiettivi**

- Dallo Schema al form funzionante senza scrivere messaggi, `update` o validazione.
- Due livelli d'uso: markup tuo (headless) oppure input già pronti, con un default in HTML e CSS.
- Ogni renderer dichiara il tipo di valore che legge e scrive. Il registro permette sia di sostituire un renderer predefinito sia di aggiungerne uno.
- Il compilatore controlla i path, la compatibilità tra campo e renderer e il valore in uscita.

**Fuori dalla prima versione**

- Persistenza (local, session, querystring, [`persistency.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/persistency.ts)) e blocco dell'uscita con modifiche non salvate ([`blockDialog.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/blockDialog.ts)).
- Controlli asincroni per campo.
- Adattatori per Vue, React, terminale o native.

**Cosa lo renderebbe un fallimento**

- Dover riscrivere tutti gli input per cambiare aspetto.
- Un secondo modello di validazione accanto allo Schema.
- Una copia dell'API di TanStack.

## Vincoli

- Unica dipendenza runtime: `effect`, bloccato a una versione esatta. Le verifiche sono state fatte su **4.2.1**.
- `effect/ui` è marcato `@stability experimental`: aggiornare `effect` è un'operazione deliberata, con i test verdi.
- `strict` ed `exactOptionalPropertyTypes` attivi dal primo giorno: Effect UI li richiede. La bozza di verifica girava senza il secondo.
- Il codice riusato da effect-app richiede di controllarne prima la licenza.

## Approcci valutati

| | Cosa | Pro | Contro |
|---|---|---|---|
| A | Componente headless generato dallo Schema | markup libero, poco codice | lo stato vive nel form, il genitore riceve eventi |
| B | Solo funzioni pure, come `Validation` di Effect | controllo totale | messaggi e `update` da riscrivere in ogni form |
| C | Form completo già disegnato | il più rapido | porta con sé un aspetto da personalizzare |

**Scelta: A come base, con C sopra tramite `init` e registro degli input.** Le funzioni pure di B restano il nucleo interno.

`Validation` di `effect/ui` non basta come nucleo: ha campi piatti e regole scritte a mano, senza path annidati, array o metadati ricavati dallo Schema.

## API

```ts
// una volta per applicazione
export const omega = OmegaForm.init({
  trans,   // facoltativo: traduzioni di label e messaggi
  frame,   // facoltativo: cornice label + controllo + errore
  errors,  // facoltativo: come disegnare il riepilogo
  inputs: {
    rating: OmegaForm.renderer<number>((h, f) =>
      f.frame(Stars(h, {
        props: { value: f.value ?? 0 },
        onEmit: { Rated: ({ value }) => f.change(value) }
      })))
  }
})

// una volta per form, a livello di modulo
const User = Schema.Struct({ name: Schema.String, score: Schema.Number })
const UserForm = omega.make("UserForm", User, {
  i18nNamespace: "user",
  save: (user) => SaveUser.make({ user })   // un Command.Service che può fallire con OmegaForm.Rejected
})

// nella view di un componente Effect UI
UserForm.Form(h, {
  props: { initial: { name: "Ada" } },
  onEmit: { Submitted: ({ value }) => Msg.SavedUser({ value }) },
  view: (form) => form.root(h.form).children(
    UserForm.Input(h, "name"),
    UserForm.Input(h, "score", { label: "Voto", type: "rating" }),
    UserForm.Errors(h),
    form.submit(h.button).children("Salva"),
    UserForm.Status(h))
})
```

`omega.make` restituisce:

| Membro | Cosa fa |
|---|---|
| `Form` | componente headless: stato, validazione, submit |
| `Input(h, path, { label?, type?, options?, required?, validateOnBlur? })` | un campo, scelto dal registro |
| `Errors(h)` | riepilogo degli errori |
| `Status(h)` | `role="status"` con "Saving…" durante il salvataggio |
| `AutoGen(h, { pick?, omit?, order?, sort?, filterMap?, labelMap? })` | tutti i campi dallo Schema |

Parti ricevute dalla `view` di `Form`:

| Parte | Cosa fa |
|---|---|
| `root` | applica `novalidate` e il submit al tuo `<form>` |
| `field(path, { validateOnBlur? })` | valore, errori, label, `required`, gli `id` di controllo ed errore e parte `input`, per disegnare un campo da zero |
| `array(path)` | `rows` (con `key`, `index`, `path` e parte `remove`) e parte `add` |
| `tag(path)` | il `_tag` corrente di una tagged union, per scegliere quale ramo disegnare |
| `reset` | parte per il pulsante che riporta ai valori iniziali |
| `values` | bozza corrente in sola lettura (`Draft`) |
| `isDirty`, `isValid`, `submitted` | modifiche rispetto all'avvio, esito della validazione completa di questa bozza e presenza di un tentativo di submit. `isValid` è `undefined` finché la bozza corrente non è stata validata, e leggerlo non avvia la validazione |
| `submit` | parte per il pulsante di invio: in caricamento (`data-loading`) durante il salvataggio, mai `disabled` |
| `saving` | vero durante il salvataggio |

Props di `Form`: `initial` (valori codificati parziali, anche annidati, letti solo all'avvio). Cambiare `key` fa ripartire il form con il nuovo `initial`.

Il form non ha una prop `disabled`. Chi non può modificare i dati li vede come testo, non come un form spento.

I path usano solo il punto, anche negli array: `users.0.name`. OmegaForm attuale usa `users[0].name`.

## Dalla bozza al submit

| Rappresentazione | Dove si usa | Esempio |
|---|---|---|
| `Draft` | Stato modificabile del form. Può contenere campi mancanti e testo numerico incompleto. | `{ name: "Ada", score: { _tag: "PendingNumber", text: "-" } }` |
| `Encoded` | Tipo di ingresso previsto dallo Schema. Determina i path e i tipi dei campi. | `{ name: "Ada", score: 3 }` |
| `Type` | Risultato della decodifica riuscita, consegnato con `Submitted`. | Con `Schema.DateFromString` una data entra come stringa ed esce come `Date`. |

All'avvio si applicano i default alle chiavi assenti da `initial`. Il form conserva questa bozza come riferimento per `isDirty` e `reset`. Le chiavi delle struct possono mancare a qualsiasi profondità, anche nelle righe di un array. Un campo assente resta distinto da una chiave presente con valore `undefined`.

Per i campi con valore codificato di tipo `number`, la bozza può contenere un `PendingNumber` mentre si digita `-` o `1,` in italiano. Quando il numero è completo, il controllo lo sostituisce con il valore numerico. Per uno Schema che accetta stringhe in ingresso e restituisce numeri, il campo conserva invece la stringa. Svuotare il controllo segue le [regole del campo svuotato](#comportamenti-da-conservare). Il reset elimina anche il testo in corso.

Per validare, il core prepara dalla bozza un candidato di tipo `unknown` e lo passa al decoder dello Schema. Per un numero ancora incompleto passa il testo al posto dell'oggetto `PendingNumber`. Così lo Schema numerico segnala l'errore sul path corretto e il form evita di inviare l'ultimo numero valido. Nessun cast della bozza a `Encoded`. Il risultato della stessa decodifica alimenta `isValid`, gli errori e, se richiesto, `Submitted`. Un tentativo fallito lascia intatta la bozza.

## Scelta dell'input

Oggi: detect in [`OmegaInternalInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInternalInput.vue) e [`meta/checks.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/checks.ts), default in [`OmegaInputVuetify.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInputVuetify.vue), registro in [`createUseFormWithCustomInput.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/createUseFormWithCustomInput.ts) (esempio: [`InputRegistry.vue`](../../../../effect-app/libs/packages/vue-components/stories/OmegaForm/InputRegistry.vue)), elenco dei tipi in [`types.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/types.ts).

1. **Tipo:** `type` esplicito, altrimenti detect dallo Schema.
2. **Registro:** se `inputs` contiene quel tipo, vince lui, anche su un tipo predefinito.
3. **Default:** un `Match` esaustivo sui tipi predefiniti. Aggiungere un tipo senza il suo caso non compila.

Un tipo senza renderer a runtime cade su un input di testo con un avviso in console, come oggi.

| Tipo | Origine | Default |
|---|---|---|
| `string`, `email`, `date` | detect | `<input>` |
| `number` | detect | controllo che conserva il testo digitato, da scegliere nella fase 4 |
| `boolean` | detect | checkbox nativa |
| `select` | detect (`Literals`, `_tag`) | `<select>` |
| `multiple` | detect (array di valori) | `Select` del kit con `multiple` |
| `password` | solo con `type` | `<input type="password">` |
| `unknown` | detect | `<input>` di testo |
| `text` | `type` | `<textarea>` |
| `radio`, `range`, `tel`, `url`, `color`, `time`, `search` | `type` | elemento nativo |
| `switch` | `type` | solo per effetti immediati e percepibili. Per le preferenze da salvare si usa una checkbox |
| `autocomplete`, `autocompletemultiple` | `type` | `Combobox` del kit |

Regole:

- **Opzioni:** esplicite se passate, altrimenti dai valori di `Schema.Literals`. Oggi vanno sempre passate a mano.
- Il controllo numerico accetta sia `.` sia `,` e conserva il testo digitato anche al blur. La conversione per lo Schema non deve riscrivere il testo visibile. I limiti si verificano in validazione.
- Il renderer applica [le preferenze di scrittura e autofill](../../../README.md#respect-what-people-type). Il token HTML `autocomplete` descrive lo scopo del campo ed è indipendente dal renderer `Combobox`.

### Contratto dei renderer

`OmegaForm.renderer<V>` dichiara il valore che il controllo sa leggere e scrivere. Per esempio, `rating` lavora con `number`. L'estratto mostra come `V` determina le operazioni disponibili sul campo.

```ts
type Renderer<V> = (h: Html.H<InputMessage>, field: Field<V>) => View

interface Field<V> {
  readonly value: V | null | undefined
  readonly pendingText: string | undefined
  readonly pendingNumber: [V] extends [number] ? (text: string) => InputMessage : never
  readonly change: (value: V) => InputMessage
  readonly clear: () => InputMessage
  readonly blur: () => InputMessage
  readonly frame: (control: View) => View
  // Anche id, path, label, type, required, errors, options e meta
}
```

Il controllo numerico invia il testo incompleto con `pendingNumber(text)`. Il form lo restituisce in `pendingText` con `value: undefined`. `change(value)` e `clear()` eliminano il testo in corso. Se al renderer serve stato locale, per esempio per un popup, disegna un componente e ne mappa gli eventi sui messaggi del campo.

Per un path `P`, `Input` ricava `NonNullable<At<Encoded, P>>`. Per scegliere un renderer esplicito, il valore del campo deve essere assegnabile a `V` in lettura e `V` deve essere assegnabile al campo in scrittura. Si confrontano i tipi interi, comprese le union. Un renderer che può scrivere qualunque numero non è sicuro per un campo limitato a `1 | 2 | 3`. I controlli a opzioni ricavano il tipo dei valori dalle alternative ammesse. Una sostituzione in `init` deve conservare il contratto del renderer predefinito anche quando lo sceglie `AutoGen`.

```ts
UserForm.Input(h, "score", { type: "rating" })
// @ts-expect-error rating scrive numeri e name è una stringa
UserForm.Input(h, "name", { type: "rating" })
// @ts-expect-error il registro non contiene stars
UserForm.Input(h, "score", { type: "stars" })
```

### Cornice e CSS

`frame` disegna label, controllo ed errore; si sostituisce una volta in `init`. Un renderer che non lo chiama disegna tutto da sé, utile per una checkbox con la label a fianco.

Anche i renderer personalizzati collegano la label visibile al controllo e distinguono gli stati iniziale, hover, focus, compilato ed errore. Ogni azione deve essere accessibile da tastiera. Il CSS di OmegaForm adotta un indicatore di focus coerente sui propri controlli e l'applicazione lo estende a tutti gli elementi interattivi della pagina.

Il CSS di default sta in un solo file, importato a parte: classi `omega-*`, variabili `--omega-*`, stato dagli attributi ARIA e `data-*`. Chi non lo importa ottiene HTML senza stile ma funzionante.

## Label automatiche

Oggi: `useErrorLabel` in [`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts), usata da [`OmegaInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInput.vue).

In ordine:

1. `label` esplicita (o `labelMap` in `AutoGen`)
2. `trans` con chiave `{i18nNamespace}.fields.{path}`
3. `trans` con chiave `general.fields.{path}`
4. annotazione `title` dello Schema
5. ultimo segmento del path reso leggibile: `firstName` diventa `First Name`

Nelle chiavi di traduzione gli indici si tolgono: `users.0.name` usa `users.name`.

`Input`, `AutoGen`, `Errors` e `form.field` usano la stessa funzione. Corregge tre difetti attuali:

| Caso | Oggi | Nuovo |
|---|---|---|
| `address.city` | `Address.city` | `City` |
| campo in un array | indice nella label e nella chiave di traduzione | `Name`, una chiave per tutte le righe |
| [`AutoGen`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaAutoGen.vue) senza `labelMap` | path grezzo | regola comune |

## Errori

Oggi: [`OmegaErrorsInternal.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaErrorsInternal.vue) per il riepilogo, [`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts) per la raccolta, [`validation/localized.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/localized.ts) per i messaggi.

- Lo Schema valida l'intera bozza al submit. Finché non ci sono errori dello Schema visibili, la digitazione aggiorna solo la bozza.
- Dopo un submit fallito, ogni cambio di valore rivalida lo Schema finché restano errori da correggere. Si aggiornano solo i messaggi sui path già in errore, sia sul campo sia nel riepilogo. Un errore può dipendere da un altro campo. I nuovi errori si mostrano al prossimo submit o al blur previsto per quel campo.
- Al blur si valida solo un campo modificato che guida la UI, per esempio un filtro o la scelta di un ramo. Si mostrano solo gli errori di quel campo e li si ricontrolla alle successive modifiche del valore fino alla correzione. Un campo guida la UI quando lo dice `validateOnBlur: true`, su `Input` o su `field`; un `_tag` la guida sempre. Lo ha deciso Davide il 2026-12-18.
- Il campo mostra il primo errore in testo. Il controllo riceve `aria-invalid` e il riferimento al messaggio in `aria-describedby` finché è visibile.
- **Riepilogo (`Errors`):** sta sempre in fondo al form, subito prima dei pulsanti (Davide, 2026-12-18). Contiene una voce per campo, con il primo errore e un pulsante che porta il focus al controllo tramite il suo `id`. Non è una seconda `<label for>`, come oggi: due label sullo stesso input ne raddoppiano il nome accessibile ("Name Name"), e una label non si raggiunge da tastiera. Gli errori di campi non disegnati, e di quelli disegnati con `form.field`, che non si registra, compaiono comunque, come testo, con la label automatica. Gli errori senza path compaiono come generali.
- **Union senza ramo:** quando il `_tag` manca o non esiste e nessun ramo è applicabile, l'errore esce su `X._tag`, dove sta la select, e non sulla union.
- **Messaggi:** passano da `trans` con le chiavi attuali (`validation.empty`, `validation.string.minLength`...), con un default in inglese.
- Il focus conserva gli errori e non avvia la validazione. Dopo un submit non valido il form porta il focus sul primo controllo errato.
- La UI nasconde gli errori del server tramite `rejections` alla modifica del valore interessato. Il reset ripristina la bozza iniziale, azzera i tentativi e rimuove anche i messaggi del server relativi alla bozza precedente, compresi quelli che arrivano dopo. Un nuovo invio valido li cancella tutti, come ha deciso Davide il 2026-12-18: il form lancia `save`, quindi sa quando arriva una nuova risposta.

## Comportamenti da conservare

- **Campo svuotato** (`handleChange` in [`OmegaInternalInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInternalInput.vue)): diventa `null` se lo Schema ammette null, `undefined` se ammette undefined; la chiave sparisce se è `optionalKey`; altrimenti resta il valore vuoto.
- **Struct annullabile:** quando si compila un figlio, i fratelli non toccati prendono il loro default (`fillNestedDefaults` in [`meta/defaults.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/defaults.ts)).
- **Uscita:** lo stato conserva il `Draft` anche dopo un submit riuscito. Solo `Submitted` consegna al genitore il valore decodificato (`Type`).
- **Cambio di ramo in una union** ([`OmegaTaggedUnion.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaTaggedUnion.vue), [`OmegaTaggedUnionInternal.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaTaggedUnionInternal.vue)): i valori del ramo precedente restano nello stato; la decodifica scarta quelli che non servono.

## Architettura

```
core/      nessun import da effect/ui
  meta       AST dello Schema -> metadati per path, default
  path       tipi Path/At, get, set, delete
  draft      inizializzazione, modifiche parziali, preparazione del candidato
  validate   candidato -> valore decodificato oppure errori per path
  label      risoluzione delle label
  state      stato e transizioni pure (change, submit, reset, righe)
ui/
  Form       componente headless, fornitore dello stato
  Input      lettore: risolve il tipo e chiama il renderer
  Errors     lettore: riepilogo
  AutoGen    lettore: elenco dei campi
  inputs     renderer di default e Match
  omega.css
init.ts      registro e make
```

[`meta/`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/) e [`validation/`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/) si ricavano dal codice attuale (circa 1.150 righe).

### Come parlano i pezzi

Effect UI offre già l'equivalente di `provide/inject(OmegaFormKey)` ([`useOmegaForm.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/useOmegaForm.ts)) e di `registerField` ([`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts)):

```ts
// Form
shares: {
  value: ({ model, collected }) => ({ ...model, errors, fields: collected }),
  schema: Shared,
  receives: ["ChangedField", "LeftField"],
  collects: { schema: FieldInfo }          // path, label, id
}

// Input
reads: { form: { provider: Form, report: (_m, props, id) => ({ path, label, id: id("control") }) } }
update: ($, m) => $.send(Form, Message.ChangedField({ path: $.props.path, value: m.value }))
```

Un input scrive direttamente nel form che lo contiene. Il fornitore prende il nome passato a `make`, quindi usare un `Input` fuori dal suo `Form` è un errore di tipo al mount, e più form convivono nella pagina.

Il form decodifica l'intera bozza al massimo una volta per revisione, al submit o durante la correzione di errori già mostrati. I lettori condividono l'esito. Dopo una modifica, l'esito precedente non certifica la nuova bozza. Né la lettura di `isValid` né il rendering avviano una decodifica. Il risultato decodificato resta privato dell'istanza del form e fuori dal Model serializzabile. Una volta consegnato con `Submitted` si dimentica, e un nuovo invio della stessa bozza decodifica di nuovo: chi lo ha ricevuto può averlo modificato (`Date`) o cancellato (`Redacted`).

### Submit

Oggi: [`submit.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/submit.ts).

Il submit nativo funziona anche con Invio nei campi a riga singola. Invio conserva il suo ruolo nelle textarea, nella composizione del testo e nella scelta dei suggerimenti. Nei form a più passi si arriva sempre a un riepilogo modificabile prima della conferma finale.

Come in Vue con `onSubmit`, il salvataggio si dà al form, che così sa quando inizia e come finisce: `save`, in `make`, riceve il valore decodificato e restituisce un `Command`. Lo ha deciso Davide il 2026-12-18. Se fallisce con `Rejected({ errors })`, con errori `{ path, message }` e path vuoto per quelli generali, il form li mostra. Se riesce, emette `Submitted` con il risultato. Senza `save`, per esempio in un form di filtri, emette subito `Submitted` con il valore decodificato. Durante il salvataggio un nuovo submit non fa nulla. Vale anche dopo un reset, che riporta subito i valori iniziali ma aspetta la risposta: un rifiuto si ignora, un successo emette comunque `Submitted`. `save` deve quindi finire sempre con un successo o con `Rejected`: un timeout va trasformato in `Rejected`, e così un'interruzione, che Effect UI non segnala.

Durante il salvataggio gli input sono disabilitati e il pulsante di invio è in caricamento: non è `disabled`, resta raggiungibile da tastiera e il testo di `Status` dice che cosa succede. Lo ha deciso Davide il 2026-12-18. Il browser toglie il focus a un campo che si disabilita, quindi il form lo passa al pulsante, e dopo un rifiuto lo porta sul primo campo errato. Se nel frattempo la persona si è spostata altrove, non lo tocca.

### Campi segreti

Ciò che arriva al frontend non è segreto: un campo `Redacted` si mostra come testo normale, anche nello stato mandato dal server. I pallini si hanno solo scegliendo `type: "password"`. Lo ha deciso Davide il 2026-12-18.

Nella bozza, e quindi nel Model, un campo segreto tiene il testo digitato, in chiaro. Il `Redacted` nasce solo alla decodifica, con la `label` dello Schema (oggi [`meta/redacted.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/redacted.ts)). Lo ha deciso Davide il 2026-12-17, al posto della regola precedente che teneva il `Redacted` anche nel Model. I messaggi d'errore non mostrano mai il valore di un segreto: al suo posto c'è `<redacted>`, anche quando l'errore viene da un altro membro della stessa union. `Form` usa `restore: false`.

## Prime verifiche da conservare nel progetto

Le bozze originali su `effect` 4.2.1 sono state scartate. All'avvio del progetto ricostruire le prove come test versionati, con `strict` ed `exactOptionalPropertyTypes` attivi. La seconda opzione era disattivata nelle bozze. Tenere distinti i casi già provati dalle nuove verifiche.

| Area | Da riprodurre dalle bozze | Nuovi casi di regressione |
|---|---|---|
| Core | Metadati, default e validazione con il piccolo adattamento che rimuove la dipendenza da effect-app | Chiave assente e `undefined` esplicito, reset dei valori annidati, data codificata come stringa e decodificata come `Date` |
| Tipi | Componente generato da uno Schema generico, path annidati validi, rifiuto di path inesistenti e tipi non registrati | `rating` su numero anche opzionale o annullabile, rifiuto su stringa e su unione di letterali numerici, rifiuto di `change("3")` e di override incompatibili |
| Rendering | `init`, registro, `Match` di default, renderer con stato locale e riepilogo `Errors` | Sostituire `3` con `-`, tentare il submit e verificare che resti `-` senza emissioni. Completare con `-2` e ripetere il submit. Atteso un solo `Submitted` con `-2` |
| Composizione | Array di struct a righe fisse, cambio di ramo di una tagged union e due form nella stessa pagina | Aggiungere e rimuovere righe con stato locale, distinguere union con tag uguali in path diversi e verificare l'isolamento tra istanze |

Eseguire i test di tipo e di comportamento in CI a ogni modifica, inclusi gli aggiornamenti di Effect. Conservare nel repository anche lo scenario di misura seguente.

### Benchmark iniziale con 100 campi

Eseguirlo appena funzionano `Form`, `Input` ed `Errors`, prima di implementare il resto dei renderer della v1. Serve a decidere se la condivisione dello stato tra i componenti è sostenibile.

1. Montare in browser una build di produzione con 100 campi stringa inizialmente vuoti che richiedono almeno un carattere, un riepilogo e un lettore di `isValid`. Usare lo stesso Schema e gli stessi valori iniziali in ogni esecuzione.
2. Dopo un riscaldamento, alternare inserimento e cancellazione sullo stesso campo per 100 modifiche, attendendo l'aggiornamento del DOM tra una modifica e l'altra. Ripetere dopo un submit non valido, con gli errori visibili.
3. Per ciascuna fase registrare mediana e p95 del tempo dall'evento all'aggiornamento del DOM, numero di decodifiche dell'intero form e numero di esecuzioni dei renderer per modifica. Annotare browser, macchina, versione di Effect e comando di esecuzione insieme ai risultati.
4. Verificare con un test automatico che la digitazione non avvii decodifiche prima del primo errore e dopo la correzione dell'ultimo. Al submit e durante le correzioni ci deve essere al massimo una decodifica completa per revisione, anche con 100 lettori. Includere un errore che si risolve modificando un altro campo. Se una modifica fa rieseguire tutti i renderer, provare a limitare gli aggiornamenti ai campi con valore, metadati o errori cambiati e ripetere la misura.

Conservare la prima misura come riferimento per i confronti successivi. La soglia di latenza va concordata sui dati raccolti, tenendo separati i tempi di esecuzione dal vincolo sul numero di decodifiche.

## Rischi, da affrontare per primi

1. **Prestazioni:** la condivisione dello stato potrebbe ridisegnare tutti i lettori a ogni modifica. Eseguire il [benchmark iniziale](#benchmark-iniziale-con-100-campi) prima di estendere il registro.
2. **Righe degli array** (oggi [`OmegaArray.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaArray.vue)): aggiunta e rimozione vogliono chiavi stabili, non l'indice, altrimenti un renderer con stato lo passa alla riga sbagliata.
3. **Metadati delle union** ([`meta/walker.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/walker.ts)): oggi sono indicizzati solo per `_tag`. Due union con lo stesso tag nello stesso Schema si mescolano: indicizzare per path e tag.
4. **AST dello Schema** ([`validation/localized.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/localized.ts)): i messaggi per le select ricostruiscono i nodi con costruttori posizionali, fragili agli aggiornamenti. Preferire un formatter degli errori.
5. **Tipi:** `Path` su Schemi profondi o ricorsivi può rallentare il compilatore. Serve un limite di profondità e un test sui tipi.

## Test

- `core/`: test unitari puri.
- `Input`, `Errors`: `Scene`, con lo stato del form fornito dal test.
- Form completo: `Play`, perché `Scene` non esegue l'`update` dei componenti headless.
- Tipi: casi `@ts-expect-error` su path, tipi di input e valore in uscita.

I [35 file di test attuali](../../../../effect-app/libs/packages/vue-components/__tests__/OmegaForm/) (142 casi) montano Vue e non si possono riusare: valgono come specifica, da tradurre tranne quelli su persistenza, dialog e Vuetify.

## Lasciato a chi implementa

- Nome del pacchetto e struttura di build.
- Nomi esatti delle classi e delle variabili CSS.
- Come `AutoGen` disegna array e union: proposta, righe con aggiungi/rimuovi e select del tag seguita dai campi del ramo.

## Da ricordare per dopo

Quando si porterà la persistenza: in [`persistency.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/persistency.ts) l'opzione `banKeys` sembra invertita, cioè salva solo le chiavi vietate.

## Riferimenti

- OmegaForm attuale: [sorgente](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/), [test](../../../../effect-app/libs/packages/vue-components/__tests__/OmegaForm/), [stories](../../../../effect-app/libs/packages/vue-components/stories/OmegaForm/)
- [Design del refactor precedente](../../../../effect-app/libs/packages/vue-components/docs/superpowers/specs/2026-04-27-omegaform-refactor-design.md)
- [Guida di Effect UI](https://github.com/Effect-TS/effect/tree/main/ai-docs/src/90_ui): `03_headless`, `05_state`, `06_forms`, `11_kit`
- [Annuncio di Effect UI](https://effect.website/blog/effect-ui)
