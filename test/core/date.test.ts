import { assert, describe, it } from "@effect/vitest"
import { dateProblem, readDate, writeDate } from "../../src/core/date.ts"

const parts = (text: string) => {
  const [day = "", month = "", year = ""] = text.split("/")
  return { day, month, year }
}

describe("dateProblem", () => {
  it("has nothing to say about a date that exists", () => {
    for (const text of ["5/3/2026", " 05 /03/2026", "29/2/2024", "31/12/0099"]) {
      assert.isUndefined(dateProblem(parts(text)), text)
    }
  })

  it("names the parts that are missing", () => {
    assert.deepStrictEqual(dateProblem(parts("/5/")), {
      key: "validation.date.missing",
      params: { day: true, month: false, year: true },
      parts: ["day", "year"]
    })
    assert.deepStrictEqual(dateProblem(parts("5/ /2026"))?.parts, ["month"])
  })

  it("knows the last day of every month", () => {
    const lastDays = {
      "31/2/2026": 28,
      "31/2/2024": 29,
      "29/2/1900": 28,
      "30/2/2000": 29,
      "31/4/2026": 30,
      "0/1/2026": 31,
      "32/1/2026": 31,
      "x/1/2026": 31,
      "1.5/1/2026": 31,
      "30/2/0096": 29
    }
    for (const [text, last] of Object.entries(lastDays)) {
      assert.deepStrictEqual(
        dateProblem(parts(text)),
        { key: "validation.date.day", params: { last }, parts: ["day"] },
        text
      )
    }
  })

  it("asks for one thing at a time: the month, then the year, then the day", () => {
    for (const text of ["1/13/2026", "1/0/2026", "1/march/2026", "40/13/26"]) {
      assert.deepStrictEqual(dateProblem(parts(text)), { key: "validation.date.month", parts: ["month"] }, text)
    }
    for (const text of ["1/1/26", "1/1/20266", "40/1/26"]) {
      assert.deepStrictEqual(dateProblem(parts(text)), { key: "validation.date.year", parts: ["year"] }, text)
    }
  })
})

describe("writeDate", () => {
  it("writes the text of a date that exists", () => {
    assert.strictEqual(writeDate(parts("5/3/2026")), "2026-03-05")
    assert.strictEqual(writeDate(parts(" 05 / 03 / 2026 ")), "2026-03-05")
    assert.isUndefined(writeDate(parts("31/2/2026")))
    assert.isUndefined(writeDate(parts("//")))
  })
})

describe("readDate", () => {
  it("splits the text of a date, without leading zeros", () => {
    const dates = {
      "2024-01-05": "5/1/2024",
      "2024-1-5": "5/1/2024",
      "2024-01-05T10:30:00.000Z": "5/1/2024",
      "2024-02-31": "31/2/2024",
      "2024-05": "/5/2024",
      "": "//"
    }
    for (const [text, expected] of Object.entries(dates)) assert.deepStrictEqual(readDate(text), parts(expected), text)
  })

  it("puts text that isn't a date whole in the day", () => {
    for (const text of ["2024", "12/25/2024", "nope", "2024-01-05x", "2026-03-05T10:", "2026-03-05T25:00:00Z"]) {
      assert.deepStrictEqual(readDate(text), { day: text, month: "", year: "" })
    }
  })
})
