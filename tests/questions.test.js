// Run from the project folder: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const json = fs.readFileSync(path.join(root, "data/islamic-questions.json"), "utf8");
const bank = JSON.parse(json);
const source = fs.readFileSync(path.join(root, "js/questions.js"), "utf8");
const TYPES = ["ILM", "AMANAH", "TABAYYUN", "TAKAFUL"];

// Runs questions.js the way a browser would, with a fake fetch.
function load(fetchResult = { ok: true, json: async () => JSON.parse(json) }) {
  const page = vm.createContext({ fetch: async () => fetchResult });
  vm.runInContext(source, page);
  return page;
}

test("every question has the agreed format", () => {
  for (const q of bank) {
    assert.ok(TYPES.includes(q.type), q.id);
    assert.ok(q.id.startsWith(q.type.toLowerCase()), q.id);
    for (const key of ["question", "explanation", "reference"]) assert.ok(q[key]?.trim(), q.id + " " + key);
    assert.ok(Number.isInteger(q.correctAnswer) && q.options[q.correctAnswer], q.id);
    assert.equal(new Set(q.options).size, q.options.length, q.id);
  }
});

test("ids are unique and each type has at least 4 questions", () => {
  assert.equal(new Set(bank.map((q) => q.id)).size, bank.length);
  for (const t of TYPES) assert.ok(bank.filter((q) => q.type === t).length >= 4, t);
});

test("random questions match the type and do not repeat until all are used", async () => {
  const page = load();
  for (const t of TYPES) {
    const count = bank.filter((q) => q.type === t).length;
    const seen = new Set();
    for (let i = 0; i < count; i++) {
      const r = await page.getRandomQuestion(t);
      assert.equal(r.data.type, t);
      seen.add(r.data.id);
    }
    assert.equal(seen.size, count);
    assert.equal((await page.getRandomQuestion(t)).success, true);
  }
});

test("lookup by id works and bad input gives a clear error", async () => {
  const page = load();
  assert.equal((await page.getQuestionById("ilm001")).data.correctAnswer, 2);
  assert.equal((await page.getQuestionById("nope")).error, "Question not found");
  assert.equal((await page.getRandomQuestion("FIQH")).error, "Unknown challenge type");
});

test("a failed download returns success: false", async () => {
  const r = await load({ ok: false, status: 404 }).getRandomQuestion("ILM");
  assert.equal(r.success, false);
  assert.match(r.error, /404/);
});

test("right, wrong and timed-out answers", () => {
  const page = load();
  assert.equal(page.isAnswerCorrect(bank[0], 2), true);
  assert.equal(page.isAnswerCorrect(bank[0], 0), false);
  assert.equal(page.isAnswerCorrect(bank[0], null), false);
});
