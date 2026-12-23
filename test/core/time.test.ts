import { assert, describe, it } from "@effect/vitest"
import { parseTime } from "../../src/core/time.ts"

const times = {
  "09:00": ["9", "09", " 9 ", "9h"],
  "09:30": ["930", "0930", "9:30", "9.30", "9,30", "9 30", "9h30"],
  "14:30": ["1430", "14.30", "14:30:00", "2:30pm", "2:30 p.m.", "230PM", "14:30pm"],
  "14:00": ["2pm", "2 p. m."],
  "01:23": ["123"],
  "12:00": ["12pm"],
  "00:00": ["0", "00", "12am", "12.00am", "12a.m.", "24", "24:00", "2400"]
}

describe("parseTime", () => {
  for (const [time, texts] of Object.entries(times)) {
    it(`reads ${time}`, () => {
      for (const text of texts) assert.strictEqual(parseTime(text), time, text)
    })
  }

  it("guesses nothing", () => {
    const texts = ["", "abc", "25", "960", "24:30", "9:5", "1 2", ":30", "14am", "0pm", "14:30:15", "9:30x", "24pm", "13am"]
    for (const text of texts) assert.isUndefined(parseTime(text), text)
  })
})
