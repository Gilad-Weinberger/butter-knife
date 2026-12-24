import { describe, expect, it } from "vitest";
import { AnswerBody, COMMENT_MAX, CommentsQuery, CreateCommentBody, CreateRequestBody, QuestionBody, type QuestionOption } from "@/shared/contracts/feedback";
import { formatAgo } from "@/lib/format";
import { checkAnswer, isVotable, localized, resultRows } from "@/shared/domain/feedback";

const options: QuestionOption[] = [
  { id: "o1", he: "א", en: "A" },
  { id: "o2", he: "ב", en: "B" },
  { id: "o3", he: "ג", en: "C" },
];
const single = { kind: "single" as const, options };
const multiple = { kind: "multiple" as const, options };
const text = { kind: "text" as const, options: [] };

describe("checkAnswer", () => {
  it("accepts an answer that fits", () => {
    expect(checkAnswer(single, { optionIds: ["o1"] })).toBe(true);
    expect(checkAnswer(multiple, { optionIds: ["o1", "o3"] })).toBe(true);
    expect(checkAnswer(text, { text: "hi" })).toBe(true);
  });
  it("accepts a skip for every kind", () => {
    for (const q of [single, multiple, text]) expect(checkAnswer(q, { skip: true })).toBe(true);
  });
  it("refuses an answer that doesn't", () => {
    expect(checkAnswer(single, { optionIds: ["o1", "o2"] })).toBe(false);
    expect(checkAnswer(multiple, { optionIds: ["o1", "o9"] })).toBe(false);
    expect(checkAnswer(single, { text: "hi" })).toBe(false);
    expect(checkAnswer(text, { optionIds: ["o1"] })).toBe(false);
  });
});

describe("resultRows", () => {
  const rows = (answered: number, counts: Record<string, number>) => resultRows({ options }, { answered, skipped: 0, counts, texts: [] }).map((r) => [r.option.id, r.count, r.percent]);
  it("sorts by count and rounds the share", () => {
    expect(rows(3, { o2: 2, o3: 1 })).toEqual([["o2", 2, 67], ["o3", 1, 33], ["o1", 0, 0]]);
  });
  it("is 0% with no answers", () => expect(rows(0, {}).every((r) => r[2] === 0)).toBe(true));
  it("counts people, so several picks can pass 100%", () => expect(rows(2, { o1: 2, o2: 2 }).slice(0, 2).map((r) => r[2])).toEqual([100, 100]));
  it("ignores an option the question doesn't have", () => expect(rows(1, { zzz: 1 }).every((r) => r[1] === 0)).toBe(true));
});

it("votes are for requests still ahead of us", () => {
  expect((["pending", "open", "planned", "in_progress", "done", "declined", "hidden"] as const).filter(isVotable)).toEqual(["open", "planned", "in_progress"]);
});

it("falls back to Hebrew", () => {
  expect(localized("שלום", "hello", "en")).toBe("hello");
  expect(localized("שלום", null, "en")).toBe("שלום");
  expect(localized("שלום", "hello", "he")).toBe("שלום");
});

it("says how long ago, without repeating the number", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  expect(formatAgo("2026-12-23T11:00:00Z", "he", now)).toBe("לפני שעה");
  expect(formatAgo("2026-12-23T07:00:00Z", "en", now)).toBe("5 hours ago");
  expect(formatAgo("2026-12-22T09:00:00Z", "en", now)).toBe("yesterday");
  expect(formatAgo("2026-12-23T12:00:30Z", "en", now)).toBe("this minute"); // the clocks differ a little
  expect(formatAgo("2026-10-01T09:00:00Z", "en", now)).toContain("2026");
});

describe("contracts", () => {
  it("trims a request and drops an empty body", () => {
    expect(CreateRequestBody.parse({ title: "  Dark mode ", body: "  " })).toEqual({ title: "Dark mode", body: undefined, images: [] });
    expect(CreateRequestBody.parse({ title: "abc", body: "one\ntwo" }).body).toBe("one\ntwo");
  });
  it("refuses short, long and control-character titles, and extra fields", () => {
    for (const title of ["  ab ", "x".repeat(121), "a\nbc", "ab\u0000c"]) expect(CreateRequestBody.safeParse({ title }).success, JSON.stringify(title)).toBe(false);
    expect(CreateRequestBody.safeParse({ title: "abc", status: "open" }).success).toBe(false);
    expect(CreateRequestBody.safeParse({ title: "abc", body: "x".repeat(2001) }).success).toBe(false);
  });
  it("checks a comment", () => {
    const ok = (o: object) => CreateCommentBody.safeParse(o).success;
    expect(CreateCommentBody.parse({ body: "  one\ntwo " })).toEqual({ body: "one\ntwo" });
    expect(ok({ body: "x".repeat(COMMENT_MAX) })).toBe(true);
    for (const body of ["", " \n ", "x".repeat(COMMENT_MAX + 1), "a\u0000b"]) expect(ok({ body }), JSON.stringify(body.slice(0, 9))).toBe(false);
    expect(ok({ body: "hi", author_id: "someone" })).toBe(false);
  });
  it("starts from the first comment, or after one", () => {
    expect(CommentsQuery.parse({})).toEqual({ after: 0 });
    expect(CommentsQuery.parse({ after: "12" })).toEqual({ after: 12 });
    for (const after of ["-1", "1.5", "x", "9007199254740993"]) expect(CommentsQuery.safeParse({ after }).success, after).toBe(false);
  });
  it("takes exactly one kind of answer", () => {
    expect(AnswerBody.safeParse({ optionIds: ["o1", "o1"] }).success).toBe(false);
    expect(AnswerBody.safeParse({ optionIds: [] }).success).toBe(false);
    expect(AnswerBody.safeParse({ text: "   " }).success).toBe(false);
    expect(AnswerBody.safeParse({ text: "x", skip: true }).success).toBe(false);
    expect(AnswerBody.safeParse({ skip: true }).success).toBe(true);
  });
  it("checks a question's options and translation", () => {
    const q = (o: object) => QuestionBody.safeParse({ kind: "single", promptHe: "שאלה", options: [{ he: "א" }, { he: "ב" }], ...o }).success;
    expect(q({})).toBe(true);
    expect(q({ options: [{ he: "א" }] })).toBe(false);
    expect(q({ options: Array.from({ length: 9 }, () => ({ he: "א" })) })).toBe(false);
    expect(q({ kind: "text" })).toBe(false);
    expect(q({ kind: "text", options: [] })).toBe(true);
    expect(q({ promptEn: "Question" })).toBe(false);
    expect(q({ promptEn: "Question", options: [{ he: "א", en: "A" }, { he: "ב", en: "B" }] })).toBe(true);
  });
});
