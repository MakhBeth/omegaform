import { noWriteFromSubscription } from "../../src/oxlint/rules/no-write-from-subscription.ts"
import { tester } from "./tester.ts"

const component = (update: string, subscriptions = "() => [Subscription.make('price', prices.pipe(Stream.map(Message.Ticked)))]") =>
  `Html.component({ name: "Price" }).make({ update: ${update}, subscriptions: ${subscriptions} })`
const write = `($, { amount }) => $.send(A.Form, A.write("amount", amount))`

tester.run("no-write-from-subscription", noWriteFromSubscription, {
  valid: [
    component(`{ Ticked: ($, { amount }) => $.set(amount), Clicked: ${write} }`),
    component(`{ Ticked: ($) => $.run(File.write("a", "b")) }`),
    `Html.component({ name: "Office" }).make({ update: ${write} })`
  ],
  invalid: [
    { code: component(`{ Ticked: ${write} }`), errors: [{ messageId: "live" }] },
    { code: component(write), errors: [{ messageId: "live" }] },
    { code: component(`{ Ticked: ($, { amount }) => $.set(amount).send(A.Form, A.write("amount", amount)) }`), errors: [{ messageId: "live" }] },
    {
      code: component(`{ Ticked: ${write} }`, "() => [Subscription.make('price', prices.pipe(Stream.map((amount) => Message.Ticked({ amount }))))]"),
      errors: [{ messageId: "live" }]
    }
  ]
})
