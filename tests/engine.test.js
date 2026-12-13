// Run: node tests/engine.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const E = require("../www/js/engine.js");

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../www/recipes.js"), "utf8"), sandbox);
const BOOK = sandbox.window.RECIPES;
const R = Object.fromEntries(BOOK.map((r) => [r.id, E.fromBook(r)]));
let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error("FAIL:", name, "\n ", e.message); process.exitCode = 1; } }
const ing = (r, name) => E.allIngredients(r).find((i) => i.name.toLowerCase().startsWith(name.toLowerCase()));

t("numbers and fractions", () => {
  assert.strictEqual(E.parseNumber("2½"), 2.5);
  assert.strictEqual(E.parseNumber("½"), 0.5);
  assert.strictEqual(E.parseNumber("1 1/2"), 1.5);
  assert.strictEqual(E.parseNumber("३"), 3);
  assert.deepStrictEqual([E.parseRange("10–15").min, E.parseRange("10–15").max], [10, 15]);
});

t("formula: factor = desired / original", () => {
  assert.strictEqual(E.scaleFactor(15, 10), 10 / 15);
  assert.strictEqual(E.scaleFactor(4, 10), 2.5);
  assert.strictEqual(E.scaleFactor(6, 3), 0.5);
  assert.strictEqual(E.scaleFactor(25, 100), 4);
  assert.strictEqual(E.scaleFactor(15, 500), 500 / 15);
  assert.strictEqual(E.scaleFactor(0, 5), null);
});

t("range scales as a range: salt 10–15 g for 4 breads -> 20–30 g for 8", () => {
  const i = E.parseIngredientLine("Salt – 10–15 g");
  assert.strictEqual(i.behaviour, "range");
  const s = E.scaleIngredient(i, E.scaleFactor(4, 8));
  assert.strictEqual(E.fmtAmount(s.min, s.max, s.unit), "20–30 g");
});

t("book parsing: samosa dough", () => {
  const r = R.samosa;
  const maida = ing(r, "Maida");
  assert.deepStrictEqual([maida.min, maida.unit, maida.kind], [2, "kg", "quantity"]);
  const aj = ing(r, "Ajwain");
  assert.strictEqual(aj.min, 12); assert.strictEqual(aj.unit, "g");
  assert.strictEqual(aj.alt[0].min, 2.5); assert.strictEqual(aj.alt[0].unit, "tsp");
  const water = ing(r, "Water");
  assert.deepStrictEqual([water.min, water.max, water.unit], [700, 800, "ml"]);
  assert.ok(/as needed/.test(water.note));
  const chana = ing(r, "boiled chana"); assert.ok(chana.optional); assert.strictEqual(chana.min, 200);
  const phoron = ing(r, "panch phoron"); assert.ok(phoron.optional); assert.strictEqual(phoron.min, 5);
  assert.strictEqual(ing(r, "Green dhaniya").kind, "asreq");
});

t("original text is preserved on every ingredient", () => {
  BOOK.forEach((b) => {
    const r = R[b.id];
    E.allIngredients(r).forEach((i) => assert.ok(i.original && i.original.length));
  });
  assert.strictEqual(R.samosa.bookText.ingredients[0], "Maida – 2 kg");
});

t("ambiguous and missing quantities are flagged, not invented", () => {
  const m = R["momfali-chakhna"];
  const besan = ing(m, "Gram flour"); assert.strictEqual(besan.unit, "x:bowl");
  const water = ing(m, "Water"); assert.ok(water.flags.some((f) => /ambiguous/.test(f)));
  const salt = ing(m, "Salt"); assert.strictEqual(salt.kind, "unspecified"); assert.strictEqual(salt.min, null);
  assert.strictEqual(ing(m, "Time").kind, "info");
  const cp = R["chilli-paneer"];
  E.allIngredients(cp).forEach((i) => assert.strictEqual(i.min, null));
  const tom = ing(R["tomato-soup"], "Tomatoes"); assert.strictEqual(tom.min, 7); assert.ok(tom.flags.length);
  assert.strictEqual(ing(R.upama, "Salt").kind, "taste");
});

t("pieces round to whole pieces", () => {
  const card = ing(R.balusahi, "Cardamom");
  assert.strictEqual(card.behaviour, "whole");
  const s = E.scaleIngredient(card, 0.25); // 10 pcs -> 2.5 -> 3
  assert.strictEqual(s.min, 3);
  assert.ok(s.warn.some((w) => /Rounded/.test(w)));
  const bp = ing(R["momfali-chakhna"], "Black pepper");
  const s2 = E.scaleIngredient(bp, 2);
  assert.deepStrictEqual([s2.min, s2.max], [50, 60]);
});

t("scaling never changes the saved recipe", () => {
  const before = JSON.stringify(R.balusahi);
  E.scaleRecipe(R.balusahi, 7);
  assert.strictEqual(JSON.stringify(R.balusahi), before);
});

t("feast for 25 devotees -> 150 devotees", () => {
  const sc = E.scaleRecipe(R["feast-25"], 150);
  assert.strictEqual(sc.factor, 6);
  const rice = sc.groups[0].items[0];
  assert.strictEqual(E.fmtAmount(rice.min, rice.max, rice.unit), "24 kg");
  const milk = sc.groups.find((g) => g.title === "Kheer").items[0];
  assert.strictEqual(E.fmtAmount(milk.min, milk.max, milk.unit), "30 L");
  assert.ok(sc.warnings.some((w) => w.level === "capacity"));
  const pm = sc.groups.find((g) => g.title === "Other items").items.find((i) => /Paneer masala/.test(i.name));
  assert.strictEqual(pm.min, 6); assert.strictEqual(pm.unit, "x:packet");
});

t("sensitive ingredients scale in proportion but warn on big changes", () => {
  const sc = E.scaleRecipe(R.balusahi, 5);
  const salt = sc.groups[0].items.find((i) => i.name === "Salt");
  assert.strictEqual(salt.min, 15);
  assert.ok(salt.warn.length);
  assert.ok(sc.warnings.some((w) => w.level === "review"));
});

t("display rounding and unit promotion", () => {
  assert.strictEqual(E.fmtAmount(1500, 1500, "g"), "1.5 kg");
  assert.strictEqual(E.fmtAmount(2.5, 2.5, "tsp"), "2½ tsp");
  assert.strictEqual(E.fmtAmount(0.5, 0.5, "kg"), "500 g");
  assert.strictEqual(E.fmtAmount(700, 1200, "ml"), "0.7–1.2 L");
});

t("unit converter", () => {
  assert.strictEqual(E.convert(2500, "g", "kg").value, 2.5);
  assert.strictEqual(E.convert(750, "ml", "l").value, 0.75);
  assert.strictEqual(E.convert(1, "cup", "ml", null, { cupMl: 240 }).value, 240);
  assert.strictEqual(E.convert(1, "tbsp", "tsp").value, 3);
  const flour = E.convert(1, "cup", "g", "maida", { cupMl: 240 });
  const sugar = E.convert(1, "cup", "g", "sugar", { cupMl: 240 });
  assert.ok(Math.abs(flour.value - sugar.value) > 50, "flour and sugar must weigh differently");
  assert.strictEqual(flour.source, "reference");
  assert.ok(E.convert(1, "cup", "g", "mystery powder").error);
});

t("custom kitchen measurement: 25 g sugar in my 1/8 cup", () => {
  const ctx = { cupMl: 240, custom: [{ ingredient: "sugar", grams: 25, amount: 0.125, unit: "cup", label: "my 1/8 cup" }] };
  const r = E.convert(1, "cup", "g", "Sugar", ctx);
  assert.strictEqual(Math.round(r.value), 200);
  assert.strictEqual(r.source, "custom");
});

t("recipe's own weight/volume pair is used for conversion", () => {
  const bp = ing(R.balusahi, "Baking powder"); // 3 tsp (15 g)
  assert.strictEqual(bp.conv.source, "recipe");
  const r = E.convert(1, "tsp", "g", bp.name, {}, bp.conv);
  assert.strictEqual(r.value, 5);
});

t("fraction calculator", () => {
  assert.strictEqual(E.calcFraction("3/4 + 1/8").fraction, "7/8");
  assert.strictEqual(E.calcFraction("2½ × 3").mixed, "7 1/2");
  assert.strictEqual(E.calcFraction("(1 1/2 + ¾) / 2").mixed, "1 1/8");
  assert.throws(() => E.calcFraction("1/0"));
  assert.throws(() => E.calcFraction("alert(1)"));
});

t("reverse calculation: limiting ingredient", () => {
  const bread = { name: "Test bread", yield: { qty: 4, unit: "breads" }, groups: [{ title: "x", items: E.parseIngredientLines(["Maida – 500 g", "Yeast – 10 g", "Salt – 10–15 g"]) }] };
  const r = E.maxYield(bread, [{ name: "maida", qty: 2, unit: "kg" }, { name: "yeast", qty: 25, unit: "g" }]);
  assert.ok(r.ok);
  assert.strictEqual(r.limiting.name, "Yeast");
  assert.strictEqual(r.completeYield, 10);
  const r2 = E.maxYield(bread, [{ name: "मैदा", qty: 2, unit: "kg" }]);
  assert.strictEqual(r2.completeYield, 16);
});

t("batch plan", () => {
  const p = E.batchPlan({ total: 100, perBatch: 24, units: 2, prepMin: 30, cookMin: 20, start: "06:00" });
  assert.strictEqual(p.batches, 5); assert.strictEqual(p.fullBatches, 4); assert.strictEqual(p.remainder, 4);
  assert.strictEqual(p.rounds, 3); assert.strictEqual(p.totalMin, 90); assert.strictEqual(p.finishClock, "07:30");
  assert.strictEqual(p.schedule[2].qty, 4);
});

t("cost", () => {
  const sc = E.scaleRecipe(R.balusahi, 1);
  const prices = { maida: { amount: 60, per: "kg" }, sugar: { amount: 100, per: "kg" } };
  const c = E.recipeCost(sc, prices, {});
  assert.strictEqual(Math.round(c.total), 180 + 250);
  assert.ok(c.missing.length > 0);
  assert.strictEqual(E.costOf(2, "x:packet", "Paneer masala", { amount: 10, per: "x:packet" }).cost, 20);
});

t("feast planner combines ingredients", () => {
  const rec = (name, lines, y) => ({ name, yield: y, groups: [{ title: name, items: E.parseIngredientLines(lines) }] });
  const dal = rec("Dal", ["Arhar daal – 1 kg", "Salt – 30 g", "Ghee – 100 g"], { qty: 25, unit: "devotees" });
  const halwa = rec("Halwa", ["Suji – 1 kg", "Ghee – 500 g", "Sugar – 1 kg"], { qty: 1, unit: "batches" });
  const puri = rec("Puri", ["Atta – 1 kg", "Oil – for frying"], { qty: 40, unit: "pieces" });
  const p = E.planFeast({ devotees: 50, bufferPct: 10, items: [{ recipe: dal }, { recipe: halwa, servesPerYield: 20 }, { recipe: puri, perDevotee: 3 }] });
  const ghee = p.shopping.list.find((x) => x.key === "ghee");
  // dal: 100 g * 2 * 1.1 = 220 ; halwa: 500 * 2.5 * 1.1 = 1375 -> 1595 g
  assert.strictEqual(Math.round(ghee.min), 1595);
  assert.strictEqual(p.results[2].target, 165); // 50*3*1.1
  assert.ok(p.shopping.unquantified.some((x) => /Oil/.test(x.name)));
});

t("devotional checks", () => {
  const r = { groups: [{ items: E.parseIngredientLines(["Onion – 1 kg", "Rice – 2 kg"]) }], stepGroups: [] };
  const c = E.devotionalCheck(r);
  assert.deepStrictEqual(c.onionGarlic, ["onion"]);
  assert.strictEqual(c.ekadashiOk, false);
  const ok = E.devotionalCheck(R["potato-chips"]);
  assert.strictEqual(ok.onionGarlic.length, 0); assert.strictEqual(ok.forbidden.length, 0);
});

t("search by ingredient", () => {
  const list = Object.values(R);
  const res = E.searchRecipes(list, "maida");
  assert.ok(res.some((r) => r.id === "samosa") && res.some((r) => r.id === "balusahi"));
  assert.strictEqual(E.searchRecipes(list, "spring roll")[0].id, "spring-roll");
});

t("all book recipes parse and scale without throwing", () => {
  Object.values(R).forEach((r) => {
    const s = E.scaleRecipe(r, r.yield.qty * 3);
    E.recipeText(r, s, "metric", { cupMl: 240 });
    E.extractCues(r);
  });
});

t("book quantities recovered from the original PDF: Upama suji and Momfali peanuts", () => {
  const suji = ing(R.upama, "Suji");
  assert.deepStrictEqual([suji.min, suji.unit], [1, "cup"]);
  const pn = ing(R["momfali-chakhna"], "Peanuts");
  assert.deepStrictEqual([pn.min, pn.max, pn.unit], [2, 2.5, "x:bowl"]);
});

t("update 2.0.1: Butter Bread scales from 4 breads; salt range stays a range", () => {
  const bb = R["butter-bread"];
  assert.strictEqual(bb.yield.qty, 4);
  const sc = E.scaleRecipe(bb, 8);
  const salt = ing(bb, "Salt");
  const s = E.scaleIngredient(salt, sc.factor);
  assert.strictEqual(E.fmtAmount(s.min, s.max, s.unit), "20–30 g");
  const maida = E.scaleIngredient(ing(bb, "Maida"), sc.factor);
  assert.strictEqual(maida.min, 2480);
  const water = ing(bb, "Lukewarm water");
  assert.strictEqual(water.alt[0].unit, "cup");
});

t("update 2.0.1: Carob Cupcakes keep 575 g dry mix and yield 25", () => {
  const cc = R["carob-cupcakes"];
  assert.strictEqual(cc.yield.unit, "cupcakes");
  assert.strictEqual(ing(cc, "Cake mix").min + ing(cc, "Carob").min, 575);
  const sc = E.scaleRecipe(cc, 100);
  assert.strictEqual(E.scaleIngredient(ing(cc, "Cake mix"), sc.factor).min, 2220);
  assert.strictEqual(ing(cc, "Chocolate essence").kind, "unspecified");
  assert.ok(E.extractCues(cc).temps.some((x) => x.text === "175°C"));
});

t("cooking cues: temperature and time are found, not multiplied", () => {
  const c = E.extractCues(R["potato-chips"]);
  assert.ok(c.temps.some((x) => x.text === "170°C"));
  const b = E.extractCues(R.balusahi);
  assert.ok(b.times.some((x) => x.kind === "rest" && x.min === 30));
});

console.log(passed + " tests passed" + (process.exitCode ? " (with failures)" : ""));
