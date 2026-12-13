/* Bhoga Smart Kitchen — calculator, feast planner, lists, assistant, settings. */
(function (App, E, S, AI) {
  "use strict";
  var esc = App.esc, $ = App.$, $$ = App.$$, toast = App.toast, save = App.save, go = App.go;
  function db() { return S.db; }
  function settings() { return S.db.settings; }
  function field(label, inner, cls) { return '<label class="field' + (cls ? " " + cls : "") + '"><span>' + label + "</span>" + inner + "</label>"; }
  function recipeSelect(id, sel, attrs, includeSections) {
    var opts = S.list().map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === sel ? " selected" : "") + ">" + esc(r.name) + "</option>"; });
    if (includeSections) {
      var f = S.get("feast-25");
      if (f) f.groups.forEach(function (g) { var v = "feast-25#" + g.title; opts.push('<option value="' + esc(v) + '"' + (v === sel ? " selected" : "") + ">" + esc(g.title) + " (from Food for 25)</option>"); });
    }
    return '<select id="' + id + '" ' + (attrs || "") + ">" + opts.join("") + "</select>";
  }
  function ingredientDatalist() {
    var seen = {}, out = [];
    S.list().forEach(function (r) { E.allIngredients(r).forEach(function (i) { var k = E.canonical(i.name); if (k && !seen[k]) { seen[k] = 1; out.push(k); } }); });
    Object.keys(E.REF_DENSITY).forEach(function (k) { if (!seen[k]) { seen[k] = 1; out.push(k); } });
    return '<datalist id="ingList">' + out.sort().map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</datalist>";
  }
  var C = App.ui.calc = App.ui.calc || { recipe: null, desired: null, conv: { v: 1, from: "cup", to: "g", ing: "maida" }, frac: "3/4 + 1/8", have: { recipe: "*", rows: [{ name: "maida", qty: 2, unit: "kg" }] }, batch: { total: 100, perTray: 12, trays: 2, units: 1, prepMin: 30, cookMin: 20, gapMin: 5, start: "06:00" }, cost: { recipe: null, desired: null } };

  /* ========================================================= CALCULATOR */
  var CALC_TABS = [["recipe", "Recipe"], ["convert", "Convert"], ["fraction", "Fractions"], ["have", "I have…"], ["batch", "Batches"], ["cost", "Cost"], ["measures", "My measures"]];
  App.routes.calc = function (tab) {
    tab = tab || "recipe";
    var body = (CALC[tab] || CALC.recipe)();
    return '<div class="screen"><h1 class="title">Smart Kitchen Calculator</h1>' +
      '<div class="chips scroll">' + CALC_TABS.map(function (t) { return '<a class="chip' + (t[0] === tab ? " on" : "") + '" href="#/calc/' + t[0] + '">' + t[1] + "</a>"; }).join("") + "</div>" +
      '<div id="calcBody">' + body + "</div></div>";
  };
  function rerenderCalc() { var tab = (location.hash.split("/")[2] || "recipe").split("?")[0]; var b = $("#calcBody"); if (b) b.innerHTML = (CALC[tab] || CALC.recipe)(true); }

  var CALC = {};
  CALC.recipe = function (partial) {
    var r = App.recipeById(C.recipe) || S.list()[0]; C.recipe = r.id;
    var d = C.desired != null ? C.desired : r.yield.qty, sc = E.scaleRecipe(r, d);
    var res = '<div id="calcRes"><div class="factor-line">Scaling factor = ' + E.fmtNum(d, 3) + " ÷ " + E.fmtNum(r.yield.qty, 3) + " = <b>×" + E.fmtNum(sc.factor, 4) + "</b></div>" +
      sc.warnings.map(function (w) { return '<div class="warn ' + w.level + '">' + esc(w.text) + "</div>"; }).join("") +
      '<div class="ings">' + App.ingredientRows(r, sc, { noCheck: true }) + "</div>" +
      '<div class="row"><button class="btn" data-act="calcCopy">Copy</button><button class="btn" data-act="calcAdd">Add to shopping list</button><button class="btn" data-act="go" data-arg="#/r/' + esc(r.id) + '">Open recipe</button></div></div>';
    if (partial === "res") return res;
    return '<div class="card-s">' + field("Recipe", recipeSelect("cRecipe", r.id, 'data-in="cRecipe"', true)) +
      '<div class="two">' + field("Original yield", '<input value="' + E.fmtNum(r.yield.qty, 3) + " " + esc(E.yieldName(r.yield, r.yield.qty)) + '" disabled>') +
      field("Desired quantity (" + esc(r.yield.unit) + ")", '<input type="number" step="any" min="0" inputmode="decimal" value="' + E.fmtNum(d, 3) + '" data-in="cDesired">') + "</div>" + App.modeSeg() + "</div>" + res;
  };
  App.inputs.cRecipe = function (el) { C.recipe = el.value; C.desired = null; rerenderCalc(); };
  App.inputs.cDesired = function (el) { var v = E.parseNumber(el.value); if (v == null) return; C.desired = v; $("#calcRes").outerHTML = CALC.recipe("res"); };
  App.actions.calcCopy = function () { var r = App.recipeById(C.recipe); App.copyText(E.recipeText(r, E.scaleRecipe(r, C.desired != null ? C.desired : r.yield.qty), App.displayMode(), App.ctx(), { steps: false })); };
  App.actions.calcAdd = function () { var r = App.recipeById(C.recipe), sc = E.scaleRecipe(r, C.desired != null ? C.desired : r.yield.qty); toast(App.addToShopping(sc.groups.reduce(function (a, g) { return a.concat(g.items); }, []), r.name) + " items added"); };
  var _origMode = App.actions.mode;
  App.actions.mode = function (el) { if ($("#calcBody")) { App.ui.mode = el.dataset.arg; rerenderCalc(); } else _origMode(el); };

  CALC.convert = function () {
    var c = C.conv, r = E.convert(+c.v, c.from, c.to, c.ing, App.ctx());
    var out = r.error ? '<div class="warn bad">' + esc(r.error) + "</div>" :
      '<div class="big-result">' + esc(E.fmtNum(+c.v, 4)) + " " + esc(E.unitLabel(c.from, +c.v)) + " = <b>" + esc(E.fmtAmount(r.value, r.value, c.to)) + "</b></div>" +
      '<div class="muted small">' + (r.source === "exact" ? "Exact conversion." : r.source === "custom" ? "Using " + esc(r.note) + "." : r.source === "recipe" ? "Using " + esc(r.note) + "." : "≈ Using an " + esc(r.note) + ". Weigh your own cup for accuracy (My measures).") + " Exact value: " + E.fmtNum(r.value, 4) + "</div>";
    return '<div class="card-s"><div class="three">' + field("Amount", '<input inputmode="decimal" value="' + esc(c.v) + '" data-in="cv" data-k="v">') +
      field("From", '<select data-in="cv" data-k="from">' + App.unitOptions(c.from) + "</select>") + field("To", '<select data-in="cv" data-k="to">' + App.unitOptions(c.to) + "</select>") + "</div>" +
      field("Ingredient (needed for cups ↔ grams)", '<input list="ingList" value="' + esc(c.ing) + '" data-in="cv" data-k="ing">' + ingredientDatalist()) +
      '<div id="convRes">' + out + "</div></div>" +
      '<div class="card-s"><h3 class="sec">Why the ingredient matters</h3><p class="small">One cup of flour, sugar, butter and water do not weigh the same. Approximate reference weights for your ' + settings().cupMl + ' ml cup:</p><table class="tbl small">' +
      ["maida", "atta", "besan", "suji", "sugar", "rice", "ghee", "oil", "milk", "water"].map(function (k) { var x = E.convert(1, "cup", "g", k, App.ctx()); return "<tr><td>" + esc(k) + "</td><td>" + (x.error ? "—" : Math.round(x.value) + " g" + (x.source === "custom" ? " (yours)" : "")) + "</td></tr>"; }).join("") + "</table></div>";
  };
  App.inputs.cv = function (el) {
    var k = el.dataset.k; C.conv[k] = k === "v" ? (E.parseNumber(el.value) != null ? E.parseNumber(el.value) : el.value) : el.value;
    if (el.tagName === "SELECT") { rerenderCalc(); return; }
    var c = C.conv, r = E.convert(+c.v, c.from, c.to, c.ing, App.ctx());
    $("#convRes").innerHTML = r.error ? '<div class="warn bad">' + esc(r.error) + "</div>" : '<div class="big-result">' + esc(E.fmtNum(+c.v, 4)) + " " + esc(E.unitLabel(c.from, +c.v)) + " = <b>" + esc(E.fmtAmount(r.value, r.value, c.to)) + '</b></div><div class="muted small">' + (r.source === "exact" ? "Exact conversion." : "Using " + esc(r.note) + ".") + "</div>";
  };

  CALC.fraction = function () {
    var out;
    try { var r = E.calcFraction(C.frac); out = '<div class="big-result">= <b>' + esc(r.mixed) + "</b></div><div class=\"muted\">Fraction " + esc(r.fraction) + " · decimal " + esc(r.decimal) + "</div>"; }
    catch (e) { out = '<div class="warn bad">' + esc(e.message) + "</div>"; }
    return '<div class="card-s">' + field("Expression", '<input value="' + esc(C.frac) + '" data-in="frac" inputmode="text" placeholder="e.g. 1 1/2 + ¾, 2½ × 3, 3/4 ÷ 2">') +
      '<div class="row">' + ["½", "¼", "¾", "⅓", "⅛", "+", "−", "×", "÷", "(", ")"].map(function (s) { return '<button class="qb" data-act="fracKey" data-arg="' + s + '">' + s + "</button>"; }).join("") + '<button class="qb" data-act="fracKey" data-arg="C">C</button></div>' +
      '<div id="fracRes">' + out + "</div></div>";
  };
  App.inputs.frac = function (el) { C.frac = el.value; var o; try { var r = E.calcFraction(C.frac); o = '<div class="big-result">= <b>' + esc(r.mixed) + '</b></div><div class="muted">Fraction ' + esc(r.fraction) + " · decimal " + esc(r.decimal) + "</div>"; } catch (e) { o = '<div class="warn bad">' + esc(e.message) + "</div>"; } $("#fracRes").innerHTML = o; };
  App.actions.fracKey = function (el) { var k = el.dataset.arg; C.frac = k === "C" ? "" : C.frac + (/[+−×÷]/.test(k) ? " " + k + " " : k); rerenderCalc(); };

  CALC.have = function () {
    var h = C.have;
    var rows = h.rows.map(function (row, i) {
      return '<div class="have-row"><input list="ingList" placeholder="Ingredient" value="' + esc(row.name) + '" data-in="haveRow" data-i="' + i + '" data-k="name">' +
        '<input type="number" step="any" min="0" placeholder="Qty" value="' + esc(row.qty) + '" data-in="haveRow" data-i="' + i + '" data-k="qty">' +
        '<select data-in="haveRow" data-i="' + i + '" data-k="unit">' + App.unitOptions(row.unit, [["x:packet", "packets"], ["x:bowl", "bowls"]]) + "</select>" +
        '<button class="round small" data-act="haveDel" data-arg="' + i + '" aria-label="Remove">✕</button></div>';
    }).join("");
    return '<div class="card-s"><p class="small">Enter what you have. I find the limiting ingredient and the most complete yield you can make.</p>' +
      field("Recipe", '<select data-in="haveRecipe"><option value="*"' + (h.recipe === "*" ? " selected" : "") + ">All recipes</option>" + S.list().map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === h.recipe ? " selected" : "") + ">" + esc(r.name) + "</option>"; }).join("") + "</select>") +
      rows + ingredientDatalist() + '<div class="row"><button class="btn" data-act="haveAdd">＋ Add ingredient</button><button class="btn" data-act="haveInv">Use my inventory</button><button class="btn pri" data-act="haveCalc">Calculate</button></div></div><div id="haveRes">' + haveResult() + "</div>";
  };
  function haveResult() {
    var h = C.have, av = h.rows.filter(function (r) { return r.name && +r.qty > 0; }).map(function (r) { return { name: r.name, qty: +r.qty, unit: r.unit }; });
    if (!av.length) return "";
    var list = h.recipe === "*" ? S.list() : [App.recipeById(h.recipe)];
    var out = list.map(function (r) {
      var m = E.maxYield(r, av, App.ctx());
      if (!m.ok) return h.recipe === "*" ? "" : '<div class="warn info">' + esc(m.message) + "</div>";
      return '<div class="card-s"><h3>' + esc(r.name) + '</h3><div class="big-result">' + E.fmtNum(m.completeYield, 2) + " " + esc(E.yieldName(r.yield, m.completeYield)) + "</div>" +
        '<div class="small">Limiting ingredient: <b>' + esc(m.limiting.name) + "</b>" + (m.limiting.ranged ? " (lower end of the book's range)" : "") + " · ×" + E.fmtNum(m.factor, 3) + " of the recipe" + (r.yield.confirmed ? "" : " · yield not set in book, so shown in batches") + "</div>" +
        '<ul class="small">' + m.rows.map(function (x) { return "<li>" + (x.error ? esc(x.name + ": " + x.error) : esc(x.name) + ": have " + E.fmtNum(x.have, 3) + " " + esc(E.unitLabel(x.unit, x.have)) + ", recipe needs " + E.fmtNum(x.needPerYield, 3) + " → ×" + E.fmtNum(x.factor, 2)) + "</li>"; }).join("") + "</ul>" +
        (m.unmatched.length ? '<div class="muted small">Not in this recipe: ' + esc(m.unmatched.join(", ")) + "</div>" : "") + "</div>";
    }).join("");
    return (out || '<div class="warn info">None of your recipes use these ingredients with a quantity.</div>') + '<p class="muted small">Ingredients you did not enter are assumed to be available.</p>';
  }
  App.inputs.haveRecipe = function (el) { C.have.recipe = el.value; $("#haveRes").innerHTML = haveResult(); };
  App.inputs.haveRow = function (el) { var row = C.have.rows[+el.dataset.i]; row[el.dataset.k] = el.value; };
  App.actions.haveAdd = function () { C.have.rows.push({ name: "", qty: "", unit: "g" }); rerenderCalc(); };
  App.actions.haveDel = function (el) { C.have.rows.splice(+el.dataset.arg, 1); rerenderCalc(); };
  App.actions.haveCalc = function () { $("#haveRes").innerHTML = haveResult(); };
  App.actions.haveInv = function () { C.have.rows = db().inventory.map(function (x) { return { name: x.name, qty: x.qty, unit: x.unit }; }); if (!C.have.rows.length) toast("Your inventory is empty (Lists → Inventory)"); rerenderCalc(); };

  CALC.batch = function () {
    var b = C.batch;
    var per = (+b.perTray || 0) * (+b.trays || 1);
    var p = E.batchPlan({ total: b.total, perBatch: per, units: b.units, prepMin: b.prepMin, cookMin: b.cookMin, gapMin: b.gapMin, start: b.start });
    var res = p.error ? '<div class="warn info">' + esc(p.error) + "</div>" :
      '<div class="card-s"><div class="stats"><div><b>' + p.batches + "</b>batches</div><div><b>" + p.rounds + "</b>rounds</div><div><b>" + (p.remainder || "—") + "</b>in last batch</div><div><b>" + Math.floor(p.totalMin / 60) + "h " + Math.round(p.totalMin % 60) + "m</b>total" + (p.finishClock ? " · ends " + p.finishClock : "") + "</div></div>" +
      '<table class="tbl"><tr><th>Round</th><th>Batches</th><th>Qty</th><th>Time</th></tr>' + p.schedule.map(function (s) { return "<tr><td>" + s.round + "</td><td>" + s.batches + "</td><td>" + s.qty + "</td><td>" + (s.startClock ? s.startClock + "–" + s.endClock : s.startMin + "–" + s.endMin + " min") + "</td></tr>"; }).join("") + "</table>" +
      '<p class="muted small">Baking/cooking time per round is not changed by quantity. Preparation (' + (b.prepMin || 0) + " min) happens before the first round.</p></div>";
    function num(k, label) { return field(label, '<input type="number" step="any" min="0" value="' + esc(b[k]) + '" data-in="batch" data-k="' + k + '">'); }
    return '<div class="card-s"><div class="two">' + num("total", "Total required (pieces, kg…)") + num("perTray", "Capacity per tray / vessel") + "</div>" +
      '<div class="two">' + num("trays", "Trays per oven (1 for a vessel)") + num("units", "Ovens / vessels available") + "</div>" +
      '<div class="three">' + num("prepMin", "Preparation (min)") + num("cookMin", "Bake/cook per round (min)") + num("gapMin", "Reload gap (min)") + "</div>" +
      field("Start time", '<input type="time" value="' + esc(b.start) + '" data-in="batch" data-k="start">') + "</div><div id=\"batchRes\">" + res + "</div>";
  };
  App.inputs.batch = function (el) { C.batch[el.dataset.k] = el.value; var tmp = document.createElement("div"); tmp.innerHTML = CALC.batch(); $("#batchRes").innerHTML = tmp.querySelector("#batchRes").innerHTML; };

  var PER_UNITS = [["kg", "per kg"], ["g", "per gram"], ["l", "per litre"], ["ml", "per ml"], ["pcs", "per piece"], ["dozen", "per dozen"], ["x:packet", "per packet"], ["x:bunch", "per bunch"], ["x:mutha", "per mutha"]];
  CALC.cost = function () {
    var prices = db().prices, keys = Object.keys(prices).sort();
    var r = App.recipeById(C.cost.recipe) || S.list()[0]; C.cost.recipe = r.id;
    var d = C.cost.desired != null ? C.cost.desired : r.yield.qty, sc = E.scaleRecipe(r, d), cost = E.recipeCost(sc, prices, App.ctx());
    var y = r.yield, perLabel = { devotees: "Cost per devotee", servings: "Cost per serving", pieces: "Cost per piece", breads: "Cost per bread", cupcakes: "Cost per cupcake", packets: "Cost per packet", batches: "Cost per batch", plates: "Cost per plate", bowls: "Cost per bowl", kg: "Cost per kg", litres: "Cost per litre" }[y.unit] || "Cost per unit";
    var shop = shoppingCost();
    return '<div class="card-s"><div class="two">' + field("Currency", '<select data-in="currency"><option value="INR"' + (settings().currency === "INR" ? " selected" : "") + '>INR ₹</option><option value="NPR"' + (settings().currency === "NPR" ? " selected" : "") + ">NPR रू</option></select>") + "<div></div></div>" +
      '<h3 class="sec">Recipe cost</h3>' + field("Recipe", recipeSelect("costRecipe", r.id, 'data-in="costRecipe"', true)) +
      field("Quantity (" + esc(y.unit) + ")", '<input type="number" step="any" min="0" value="' + E.fmtNum(d, 3) + '" data-in="costDesired">') +
      '<div class="kv"><span>Total recipe cost</span><b>' + App.money(cost.total) + '</b></div><div class="kv"><span>' + perLabel + "</span><b>" + App.money(d > 0 ? cost.total / d : 0) + "</b></div>" +
      (y.unit !== "batches" ? '<div class="kv"><span>Cost per batch (book recipe ×1)</span><b>' + App.money(E.recipeCost(E.scaleRecipe(r, y.qty), prices, App.ctx()).total) + "</b></div>" : "") +
      (cost.missing.length ? '<p class="muted small">Not priced: ' + esc(cost.missing.join(", ")) + "</p>" : "") +
      '<div class="kv"><span>Estimated shopping list cost</span><b>' + App.money(shop.total) + "</b></div>" + (shop.missing ? '<p class="muted small">' + shop.missing + " shopping items have no price.</p>" : "") + "</div>" +
      '<div class="card-s"><h3 class="sec">Ingredient prices</h3><p class="muted small">Enter today\'s market prices. They stay on this phone.</p>' +
      '<div class="price-add">' + '<input list="ingList" id="pName" placeholder="Ingredient">' + '<input type="number" step="any" min="0" id="pAmt" placeholder="Price">' + '<input type="number" step="any" min="0" id="pPerQty" placeholder="Qty" value="1" title="Price is for this many units">' + '<select id="pPer">' + PER_UNITS.map(function (u) { return '<option value="' + u[0] + '">' + u[1].replace("per ", "") + "</option>"; }).join("") + '</select><button class="btn pri" data-act="priceAdd">Save</button></div>' + ingredientDatalist() +
      (keys.length ? '<table class="tbl">' + keys.map(function (k) { var p = prices[k]; return "<tr><td>" + esc(k) + "</td><td>" + App.money(p.amount) + " / " + (p.perQty && p.perQty != 1 ? p.perQty + " " : "") + esc(E.unitLabel(p.per, p.perQty || 1)) + '</td><td><button class="round small" data-act="priceDel" data-arg="' + esc(k) + '">✕</button></td></tr>'; }).join("") + "</table>" : '<p class="muted">No prices yet.</p>') + "</div>";
  };
  function shoppingCost() {
    var total = 0, missing = 0;
    db().shopping.forEach(function (it) {
      if (it.checked || it.min == null) return;
      var p = db().prices[E.canonical(it.name)];
      if (!p) { missing++; return; }
      var c = E.costOf((it.min + (it.max != null ? it.max : it.min)) / 2, it.unit, it.name, p, App.ctx());
      if (c.error) missing++; else total += c.cost;
    });
    return { total: total, missing: missing };
  }
  App.shoppingCost = shoppingCost;
  App.inputs.currency = function (el) { settings().currency = el.value; save(); rerenderCalc(); };
  App.inputs.costRecipe = function (el) { C.cost.recipe = el.value; C.cost.desired = null; rerenderCalc(); };
  App.inputs.costDesired = function (el) { var v = E.parseNumber(el.value); if (v == null) return; C.cost.desired = v; clearTimeout(App._ct); App._ct = setTimeout(function () { var y = window.scrollY; rerenderCalc(); window.scrollTo(0, y); }, 600); };
  App.actions.priceAdd = function () {
    var n = $("#pName").value.trim(), a = +$("#pAmt").value;
    if (!n || !(a >= 0) || $("#pAmt").value === "") { toast("Enter an ingredient and a price"); return; }
    db().prices[E.canonical(n)] = { amount: a, per: $("#pPer").value, perQty: +$("#pPerQty").value || 1, name: n };
    save(); rerenderCalc(); toast("Price saved");
  };
  App.actions.priceDel = function (el) { delete db().prices[el.dataset.arg]; save(); rerenderCalc(); };

  CALC.measures = function () {
    var list = db().conversions;
    return '<div class="card-s"><h3 class="sec">My kitchen measurements</h3><p class="small">Weigh an ingredient in your own cup or spoon once and save it. Example: 25 g sugar fills my ⅛ cup. Your measurements are used before any reference value.</p>' +
      '<div class="two">' + field("Ingredient", '<input list="ingList" id="mIng" placeholder="sugar">') + field("Weight (g)", '<input type="number" step="any" min="0" id="mG" placeholder="25">') + "</div>" +
      '<div class="three">' + field("Amount", '<input id="mAmt" placeholder="1/8" value="1">') + field("Measure", '<select id="mUnit"><option value="cup">cup</option><option value="tbsp">tablespoon</option><option value="tsp">teaspoon</option><option value="ml">ml</option></select>') + field("Name (optional)", '<input id="mLabel" placeholder="my small steel cup">') + "</div>" +
      '<button class="btn pri" data-act="measureAdd">Save measurement</button>' + ingredientDatalist() + "</div>" +
      (list.length ? '<div class="card-s"><table class="tbl">' + list.map(function (m) { var perCup = E.convert(1, "cup", "g", m.ingredient, { cupMl: settings().cupMl, custom: [m] }); return "<tr><td><b>" + esc(m.ingredient) + "</b><br><small>" + esc(m.label) + "</small></td><td>" + E.fmtNum(m.grams, 2) + " g = " + esc(E.fmtFraction(m.amount)) + " " + esc(E.unitLabel(m.unit, m.amount)) + "<br><small>≈ " + Math.round(perCup.value) + ' g per cup</small></td><td><button class="round small" data-act="measureDel" data-arg="' + esc(m.id) + '">✕</button></td></tr>'; }).join("") + "</table></div>" : "") +
      '<div class="card-s"><h3 class="sec">Cup size</h3>' + field("1 cup =", '<select data-in="cupMl"><option value="240"' + (settings().cupMl == 240 ? " selected" : "") + '>240 ml</option><option value="250"' + (settings().cupMl == 250 ? " selected" : "") + ">250 ml (metric cup)</option><option value=\"200\"" + (settings().cupMl == 200 ? " selected" : "") + ">200 ml (small glass)</option></select>") + '<p class="muted small">1 tablespoon = 15 ml, 1 teaspoon = 5 ml.</p></div>';
  };
  App.actions.measureAdd = function () {
    var ing = $("#mIng").value.trim(), g = +$("#mG").value, amt = E.parseNumber($("#mAmt").value), unit = $("#mUnit").value;
    if (!ing || !(g > 0) || !(amt > 0)) { toast("Enter ingredient, weight and amount"); return; }
    var label = $("#mLabel").value.trim() || (E.fmtFraction(amt) + " " + unit);
    db().conversions = db().conversions.filter(function (m) { return !(E.canonical(m.ingredient) === E.canonical(ing) && m.label === label); });
    db().conversions.unshift({ id: App.uid(), ingredient: ing, grams: g, amount: amt, unit: unit, label: label });
    save(); rerenderCalc(); toast("Saved: " + g + " g " + ing + " = " + label);
  };
  App.actions.measureDel = function (el) { db().conversions = db().conversions.filter(function (m) { return m.id !== el.dataset.arg; }); save(); rerenderCalc(); };
  App.inputs.cupMl = function (el) { settings().cupMl = +el.value; save(); rerenderCalc(); };

  /* ======================================================= SHOPPING */
  // Adds scaled ingredients to the shopping list, merging the same ingredient and unit kind.
  App.addToShopping = function (items, from) {
    var n = 0;
    items.forEach(function (s) {
      if (s.kind === "info") return;
      var key = E.canonical(s.name), list = db().shopping;
      if (s.kind !== "quantity" || s.min == null) {
        if (!list.some(function (x) { return E.canonical(x.name) === key; })) { list.push({ id: App.uid(), name: s.name, min: null, max: null, unit: null, checked: false, from: [from] }); n++; }
        return;
      }
      var info = E.unitInfo(s.unit, App.ctx()), base = info ? (info.dim === "mass" ? "g" : info.dim === "vol" ? "ml" : info.dim === "count" ? "pcs" : s.unit) : s.unit;
      var f = info && E.unitInfo(base, App.ctx()) ? info.f / E.unitInfo(base, App.ctx()).f : 1;
      var ex = list.filter(function (x) { return !x.checked && E.canonical(x.name) === key && (x.unit === base || x.unit == null); })[0];
      if (ex) {
        if (ex.unit == null) { ex.unit = base; ex.min = 0; ex.max = 0; }
        ex.min += s.min * f; ex.max += s.max * f; if (ex.from.indexOf(from) < 0) ex.from.push(from);
      } else list.push({ id: App.uid(), name: s.name, min: s.min * f, max: s.max * f, unit: base, checked: false, from: [from] });
      n++;
    });
    save();
    return n;
  };
  App.routes.lists = function (tab) {
    tab = tab || "shopping";
    var tabs = [["shopping", "Shopping list"], ["inventory", "Kitchen inventory"], ["cook", "What can I cook?"]];
    return '<div class="screen"><h1 class="title">Lists</h1><div class="chips">' + tabs.map(function (t) { return '<a class="chip' + (t[0] === tab ? " on" : "") + '" href="#/lists/' + t[0] + '">' + t[1] + "</a>"; }).join("") + "</div>" + LISTS[tab]() + "</div>";
  };
  var LISTS = {};
  function itemAmount(it) { return it.min == null ? "as required" : E.fmtAmount(it.min, it.max, it.unit); }
  LISTS.shopping = function () {
    var list = db().shopping, open = list.filter(function (x) { return !x.checked; }), done = list.filter(function (x) { return x.checked; });
    var groups = {};
    open.forEach(function (x) { var c = E.categoryOf(x.name); (groups[c] = groups[c] || []).push(x); });
    var cost = shoppingCost();
    function row(x) { return '<label class="ing' + (x.checked ? " done" : "") + '"><input type="checkbox" data-in="shopCheck" data-id="' + x.id + '"' + (x.checked ? " checked" : "") + '><span class="i-name">' + esc(x.name) + '</span><span class="i-amt">' + esc(itemAmount(x)) + '</span><span class="i-meta">' + esc((x.from || []).join(", ")) + '</span><button class="round small" data-act="shopDel" data-arg="' + x.id + '" aria-label="Remove">✕</button></label>'; }
    return '<div class="card-s"><div class="add-line"><input id="shopNew" placeholder="Add item, e.g. 2 kg sugar" data-enter="shopAdd"><button class="btn pri" data-act="shopAdd">Add</button></div></div>' +
      (list.length ? Object.keys(groups).sort().map(function (g) { return '<div class="ing-group"><h4>' + esc(g) + "</h4>" + groups[g].map(row).join("") + "</div>"; }).join("") +
        (done.length ? '<details class="ing-group"><summary>Bought (' + done.length + ")</summary>" + done.map(row).join("") + "</details>" : "") +
        (cost.total ? '<div class="kv"><span>Estimated cost (unbought)</span><b>' + App.money(cost.total) + "</b></div>" : "") +
        '<div class="row"><button class="btn" data-act="shopShare">Share (WhatsApp)</button><button class="btn" data-act="shopCopy">Copy</button><button class="btn" data-act="shopToInv">Bought → inventory</button><button class="btn danger" data-act="shopClear">Clear bought</button><button class="btn danger" data-act="shopClearAll">Clear all</button></div>'
        : '<div class="empty">' + App.lotus("lotus big") + "<p>Your shopping list is empty. Add from any recipe, the Feast Planner or the assistant.</p></div>");
  };
  function parseFree(text) {
    var t = String(text).trim(), q = E.parseQtyUnit(t);
    if (q && q.unit && q.rest) return { name: q.rest.replace(/^of\s+/i, ""), min: q.min, max: q.max, unit: q.unit };
    var m = t.match(/^(.*?)[\s–-]+(\d.*)$/);
    if (m) { var q2 = E.parseQtyUnit(m[2]); if (q2 && q2.unit) return { name: m[1].trim(), min: q2.min, max: q2.max, unit: q2.unit }; }
    return { name: t, min: null, max: null, unit: null };
  }
  App.actions.shopAdd = function () {
    var el = $("#shopNew"), v = el.value.trim(); if (!v) return;
    var p = parseFree(v);
    App.addToShopping([{ name: p.name, kind: p.min != null ? "quantity" : "asreq", min: p.min, max: p.max, unit: p.unit }], "Added by you");
    App.render(); var n = $("#shopNew"); if (n) n.focus();
  };
  App.inputs.shopCheck = function (el) { var it = db().shopping.filter(function (x) { return x.id === el.dataset.id; })[0]; if (it) { it.checked = el.checked; save(); setTimeout(App.render, 250); } };
  App.actions.shopDel = function (el) { db().shopping = db().shopping.filter(function (x) { return x.id !== el.dataset.arg; }); save(); App.render(); };
  App.actions.shopClear = function () { db().shopping = db().shopping.filter(function (x) { return !x.checked; }); save(); App.render(); };
  App.actions.shopClearAll = function () { if (confirm("Clear the whole shopping list?")) { db().shopping = []; save(); App.render(); } };
  function shopText(wa) {
    var b = wa ? "*" : "", groups = {};
    db().shopping.filter(function (x) { return !x.checked; }).forEach(function (x) { var c = E.categoryOf(x.name); (groups[c] = groups[c] || []).push(x); });
    var L = [b + "Shopping list — Bhoga" + b];
    Object.keys(groups).sort().forEach(function (g) { L.push(""); L.push(b + g + b); groups[g].forEach(function (x) { L.push("☐ " + x.name + " – " + itemAmount(x)); }); });
    return L.join("\n");
  }
  App.actions.shopShare = function () { App.shareText(shopText(true), "Shopping list"); };
  App.actions.shopCopy = function () { App.copyText(shopText(false)); };
  App.actions.shopToInv = function () {
    var n = 0;
    db().shopping.filter(function (x) { return x.checked && x.min != null; }).forEach(function (x) { addInventory(x.name, x.max != null ? x.max : x.min, x.unit); n++; });
    db().shopping = db().shopping.filter(function (x) { return !x.checked; });
    save(); App.render(); toast(n + " bought items moved to inventory");
  };

  /* ====================================================== INVENTORY */
  function addInventory(name, qty, unit) {
    var key = E.canonical(name), inv = db().inventory;
    var ex = inv.filter(function (x) { return E.canonical(x.name) === key; })[0];
    if (ex) {
      var c = E.convert(+qty, unit, ex.unit, name, App.ctx());
      if (!c.error) { ex.qty = Math.round((+ex.qty + c.value) * 1000) / 1000; return; }
    }
    inv.push({ id: App.uid(), name: name, qty: +qty, unit: unit });
  }
  LISTS.inventory = function () {
    var inv = db().inventory;
    return '<div class="card-s"><p class="small">What is in your kitchen store. Used by “What can I cook?”, the calculator and the assistant.</p>' +
      '<div class="have-row"><input list="ingList" id="invName" placeholder="Ingredient"><input type="number" step="any" min="0" id="invQty" placeholder="Qty"><select id="invUnit">' + App.unitOptions("kg", [["x:packet", "packets"]]) + '</select><button class="btn pri" data-act="invAdd">Add</button></div>' + ingredientDatalist() + "</div>" +
      (inv.length ? '<div class="card-s">' + inv.map(function (x) {
        return '<div class="have-row"><span class="i-name">' + esc(x.name) + '</span><input type="number" step="any" min="0" value="' + esc(x.qty) + '" data-in="invQty" data-id="' + x.id + '"><span>' + esc(E.unitLabel(x.unit, x.qty)) + '</span><button class="round small" data-act="invDel" data-arg="' + x.id + '">✕</button></div>';
      }).join("") + "</div>" : '<div class="empty">' + App.lotus("lotus big") + "<p>No items yet.</p></div>");
  };
  App.actions.invAdd = function () {
    var n = $("#invName").value.trim(), q = +$("#invQty").value;
    if (!n || !(q > 0)) { toast("Enter ingredient and quantity"); return; }
    addInventory(n, q, $("#invUnit").value); save(); App.render();
  };
  App.inputs.invQty = function (el) { var it = db().inventory.filter(function (x) { return x.id === el.dataset.id; })[0]; if (it && el.value !== "") { it.qty = +el.value; save(); } };
  App.actions.invDel = function (el) { db().inventory = db().inventory.filter(function (x) { return x.id !== el.dataset.arg; }); save(); App.render(); };

  App.whatCanICook = function () {
    var inv = db().inventory, have = {};
    inv.forEach(function (x) { have[E.canonical(x.name)] = x; });
    var av = inv.map(function (x) { return { name: x.name, qty: +x.qty, unit: x.unit }; });
    return S.list().map(function (r) {
      var q = E.allIngredients(r).filter(function (i) { return i.kind === "quantity" && !i.optional && !/water/i.test(i.name); });
      var missing = q.filter(function (i) { return !have[E.canonical(i.name)]; }).map(function (i) { return i.name; });
      var m = av.length ? E.maxYield(r, av, App.ctx()) : { ok: false };
      var yieldText = m.ok && !missing.length ? "up to " + E.fmtNum(m.completeYield, 2) + " " + E.yieldName(r.yield, m.completeYield) + " (limited by " + m.limiting.name + ")" : "";
      var enough = m.ok ? m.factor >= 1 : false;
      return { recipe: r, missing: missing, total: q.length, yieldText: yieldText, enough: enough };
    }).filter(function (x) { return x.total > 0; }).sort(function (a, b) { return a.missing.length - b.missing.length || (b.enough - a.enough); });
  };
  LISTS.cook = function () {
    if (!db().inventory.length) return '<div class="empty">' + App.lotus("lotus big") + '<p>Add your kitchen stock in Inventory first.</p><a class="btn" href="#/lists/inventory">Open inventory</a></div>';
    return App.whatCanICook().map(function (x) {
      var ready = !x.missing.length;
      return '<a class="rcard" href="#/r/' + esc(x.recipe.id) + '"><div class="thumb"><span>' + esc(x.recipe.emoji || "🍽️") + '</span></div><div class="rc-body"><div class="rc-name">' + esc(x.recipe.name) + "</div>" +
        '<div class="rc-meta">' + (ready ? '<span class="badge ok">You have every measured ingredient</span> ' + esc(x.yieldText) : "Missing " + x.missing.length + " of " + x.total + ": " + esc(x.missing.slice(0, 5).join(", ")) + (x.missing.length > 5 ? "…" : "")) + "</div></div></a>";
    }).join("") + '<p class="muted small">Only ingredients with a quantity are checked. Water and optional items are ignored.</p>';
  };

  /* ===================================================== FEAST PLANNER */
  App.computeFeast = function (f) {
    var items = f.items.map(function (it) { return { recipe: App.recipeById(it.recipeId), perDevotee: it.perDevotee, servesPerYield: it.servesPerYield }; }).filter(function (x) { return x.recipe; });
    return E.planFeast({ devotees: f.devotees, bufferPct: f.bufferPct, items: items }, App.ctx());
  };
  var cur = null; // feast being edited
  function newFeast(devotees) { return { id: App.uid(), name: "Sunday Feast", date: "", devotees: devotees || 150, bufferPct: 5, serveTime: "12:30", items: [] }; }
  App.routes.feast = function (id, params) {
    if (!id) {
      var list = db().feasts;
      return '<div class="screen"><h1 class="title">Feast &amp; Menu Planner</h1><p class="small">Plan temple programmes, festivals and daily prasadam: scale every dish, add a safety buffer and get one combined shopping list.</p>' +
        '<div class="row"><button class="btn pri big" data-act="feastNew" data-arg="' + esc(params.devotees || "") + '">＋ New feast</button><button class="btn big" data-act="feastTemplate" data-arg="' + esc(params.devotees || "") + '">Start from the book’s 25-devotee menu</button></div>' +
        (list.length ? list.map(function (f) { return '<a class="rcard" href="#/feast/' + esc(f.id) + '"><div class="thumb"><span>🪔</span></div><div class="rc-body"><div class="rc-name">' + esc(f.name) + '</div><div class="rc-meta">' + f.devotees + " devotees · " + f.items.length + " dishes" + (f.date ? " · " + esc(f.date) : "") + "</div></div></a>"; }).join("") : '<div class="empty">' + App.lotus("lotus big") + "<p>No saved menus yet.</p></div>") + "</div>";
    }
    if (!cur || cur.id !== id) cur = S.clone(db().feasts.filter(function (f) { return f.id === id; })[0] || null);
    if (!cur) return '<div class="screen"><p>Menu not found.</p></div>';
    var plan = App.computeFeast(cur);
    var items = cur.items.map(function (it, i) {
      var r = App.recipeById(it.recipeId); if (!r) return "";
      var y = r.yield, res = plan.results.filter(function (x) { return x.recipe.id === r.id; })[0];
      var portion = (y.unit === "batches" || y.unit === "kg" || y.unit === "litres" || y.unit === "custom") ?
        field("1 × (" + E.fmtNum(y.qty, 2) + " " + esc(E.yieldName(y, y.qty)) + ") serves how many devotees?", '<input type="number" step="any" min="0" value="' + esc(it.servesPerYield || "") + '" data-in="fItem" data-i="' + i + '" data-k="servesPerYield" placeholder="required">') :
        (y.unit === "devotees" || y.unit === "servings") ? field("Portions per devotee", '<input type="number" step="any" min="0" value="' + esc(it.perDevotee || 1) + '" data-in="fItem" data-i="' + i + '" data-k="perDevotee">') :
        field(esc(y.unit) + " per devotee", '<input type="number" step="any" min="0" value="' + esc(it.perDevotee || 1) + '" data-in="fItem" data-i="' + i + '" data-k="perDevotee">');
      return '<div class="card-s dish"><div class="dish-top"><b>' + esc(r.name) + '</b><button class="round small" data-act="fDel" data-arg="' + i + '">✕</button></div>' +
        '<div class="two">' + portion + '<div class="two">' + field("Prep min", '<input type="number" min="0" value="' + esc(it.prepMin != null ? it.prepMin : (r.times && r.times.prepMin) || "") + '" data-in="fItem" data-i="' + i + '" data-k="prepMin">') + field("Cook min", '<input type="number" min="0" value="' + esc(it.cookMin != null ? it.cookMin : (r.times && r.times.cookMin) || "") + '" data-in="fItem" data-i="' + i + '" data-k="cookMin">') + "</div></div>" +
        (res && res.error ? '<div class="warn info">' + esc(res.error) + "</div>" : res ? '<div class="small">Make <b>' + E.fmtNum(res.target, 2) + " " + esc(E.yieldName(y, res.target)) + "</b> · ×" + E.fmtNum(res.scaled.factor, 3) + ' <button class="btn small" data-act="fShow" data-arg="' + i + '">' + (App.ui.open["f" + i] ? "Hide" : "Show") + " ingredients</button></div>" + (App.ui.open["f" + i] ? '<div class="ings">' + App.ingredientRows(r, res.scaled, { noCheck: true }) + "</div>" + res.scaled.warnings.filter(function (w) { return w.level !== "info"; }).map(function (w) { return '<div class="warn ' + w.level + '">' + esc(w.text) + "</div>"; }).join("") : "") : "") + "</div>";
    }).join("");
    var sched = schedule(cur);
    var shopping = plan.shopping, prices = db().prices, total = 0, unpriced = 0;
    shopping.list.forEach(function (x) { var p = prices[x.key]; if (!p) { unpriced++; return; } var c = E.costOf((x.min + x.max) / 2, x.unit, x.name, p, App.ctx()); if (c.error) unpriced++; else total += c.cost; });
    return '<div class="screen"><a class="back" href="#/feast">‹ All menus</a><div class="card-s">' + field("Menu name", '<input value="' + esc(cur.name) + '" data-in="feast" data-k="name">') +
      '<div class="two">' + field("Devotees", '<input type="number" min="1" value="' + esc(cur.devotees) + '" data-in="feast" data-k="devotees">') + field("Extra buffer %", '<input type="number" min="0" max="100" value="' + esc(cur.bufferPct) + '" data-in="feast" data-k="bufferPct">') + "</div>" +
      '<div class="two">' + field("Date", '<input type="date" value="' + esc(cur.date) + '" data-in="feast" data-k="date">') + field("Serve at", '<input type="time" value="' + esc(cur.serveTime) + '" data-in="feast" data-k="serveTime">') + "</div></div>" +
      '<h2 class="sec">Dishes</h2>' + (items || '<p class="muted">Add dishes below.</p>') +
      '<div class="card-s add-line">' + recipeSelect("fAddSel", null, "", true) + '<button class="btn pri" data-act="fAdd">＋ Add dish</button></div>' +
      '<p class="muted small">One bread, puri or cupcake is not automatically one devotee’s serving — set the portion for each dish. Dishes whose yield is “batches” need the number of devotees one batch serves.</p>' +
      (shopping.list.length ? '<h2 class="sec">Combined shopping list</h2><div class="card-s">' + shopping.list.map(function (x) { return '<div class="kv"><span>' + esc(x.name) + ' <small class="muted">' + esc(x.from.join(", ")) + "</small></span><b>" + esc(x.text) + "</b></div>"; }).join("") +
        (shopping.unquantified.length ? '<p class="small">Also needed (no quantity in the recipes): ' + esc(shopping.unquantified.map(function (x) { return x.name; }).join(", ")) + "</p>" : "") +
        '<div class="kv"><span>Estimated cost</span><b>' + App.money(total) + "</b></div>" + (unpriced ? '<p class="muted small">' + unpriced + ' items have no price yet (Calculator → Cost). Per devotee: ' + App.money(total / Math.max(1, cur.devotees)) + "</p>" : '<div class="kv"><span>Per devotee</span><b>' + App.money(total / Math.max(1, cur.devotees)) + "</b></div>") + "</div>" : "") +
      (sched.length ? '<h2 class="sec">Preparation schedule</h2><div class="card-s"><table class="tbl"><tr><th>Dish</th><th>Start prep</th><th>Start cooking</th></tr>' + sched.map(function (s) { return "<tr><td>" + esc(s.name) + "</td><td>" + s.prep + "</td><td>" + s.cook + "</td></tr>"; }).join("") + '</table><p class="muted small">Counted back from the serving time using the prep and cook minutes you entered; add time for offering.</p></div>' : "") +
      '<div class="row sticky-actions"><button class="btn" data-act="fSave">Save menu</button><button class="btn" data-act="fShop">Add all to shopping list</button><button class="btn" data-act="fShare">Share plan</button><button class="btn" data-act="fDup">Duplicate</button><button class="btn danger" data-act="fRemove">Delete</button></div></div>';
  };
  function schedule(f) {
    if (!f.serveTime) return [];
    var p = f.serveTime.split(":"), serve = +p[0] * 60 + +p[1];
    function clk(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
    return f.items.map(function (it) {
      var r = App.recipeById(it.recipeId); if (!r) return null;
      var cook = +(it.cookMin != null && it.cookMin !== "" ? it.cookMin : (r.times && r.times.cookMin) || 0), prep = +(it.prepMin != null && it.prepMin !== "" ? it.prepMin : (r.times && r.times.prepMin) || 0);
      if (!cook && !prep) return null;
      return { name: r.name, prep: clk(serve - cook - prep), cook: clk(serve - cook), at: serve - cook - prep };
    }).filter(Boolean).sort(function (a, b) { return a.at - b.at; });
  }
  function rerenderFeast() { var y = window.scrollY; App.render(); window.scrollTo(0, y); }
  App.actions.feastNew = function (el) { cur = newFeast(+el.dataset.arg || 150); db().feasts.unshift(S.clone(cur)); save(); go("#/feast/" + cur.id); };
  App.actions.feastTemplate = function (el) {
    cur = newFeast(+el.dataset.arg || 150);
    var f = S.get("feast-25");
    cur.items = f.groups.map(function (g) { return { recipeId: "feast-25#" + g.title, perDevotee: 1 }; });
    db().feasts.unshift(S.clone(cur)); save(); go("#/feast/" + cur.id);
  };
  App.inputs.feast = function (el) {
    var k = el.dataset.k; cur[k] = /devotees|bufferPct/.test(k) ? +el.value : el.value;
    clearTimeout(App._ft); App._ft = setTimeout(function () { persistFeast(); if (el.tagName !== "INPUT" || el.type !== "text") rerenderFeast(); }, 700);
  };
  App.inputs.fItem = function (el) { var it = cur.items[+el.dataset.i]; it[el.dataset.k] = el.value === "" ? null : +el.value; clearTimeout(App._ft); App._ft = setTimeout(function () { persistFeast(); rerenderFeast(); }, 700); };
  App.actions.fAdd = function () { var id = $("#fAddSel").value, r = App.recipeById(id); cur.items.push({ recipeId: id, perDevotee: 1, servesPerYield: null, prepMin: r.times && r.times.prepMin, cookMin: r.times && r.times.cookMin }); persistFeast(); rerenderFeast(); };
  App.actions.fDel = function (el) { cur.items.splice(+el.dataset.arg, 1); persistFeast(); rerenderFeast(); };
  App.actions.fShow = function (el) { var k = "f" + el.dataset.arg; App.ui.open[k] = !App.ui.open[k]; rerenderFeast(); };
  function persistFeast() { var i = db().feasts.findIndex(function (f) { return f.id === cur.id; }); if (i >= 0) db().feasts[i] = S.clone(cur); else db().feasts.unshift(S.clone(cur)); save(); }
  App.actions.fSave = function () { persistFeast(); toast("Menu saved"); };
  App.actions.fShop = function () {
    var p = App.computeFeast(cur), n = 0;
    p.results.forEach(function (res) { if (res.scaled) n += App.addToShopping(res.scaled.groups.reduce(function (a, g) { return a.concat(g.items); }, []), cur.name); });
    toast(n + " items added to the shopping list");
  };
  App.actions.fShare = function () {
    var p = App.computeFeast(cur), L = ["*" + cur.name + "* — " + cur.devotees + " devotees" + (cur.bufferPct ? " (+" + cur.bufferPct + "% extra)" : "") + (cur.date ? " · " + cur.date : ""), ""];
    p.results.forEach(function (r) { L.push("• " + r.recipe.name + (r.error ? " — " + r.error : ": " + E.fmtNum(r.target, 2) + " " + E.yieldName(r.recipe.yield, r.target))); });
    L.push(""); L.push("*Shopping list*");
    p.shopping.list.forEach(function (x) { L.push("☐ " + x.name + " – " + x.text); });
    if (p.shopping.unquantified.length) L.push("Also: " + p.shopping.unquantified.map(function (x) { return x.name; }).join(", "));
    L.push(""); L.push("— Bhoga Recipes");
    App.shareText(L.join("\n"), cur.name);
  };
  App.actions.fDup = function () { var c = S.clone(cur); c.id = App.uid(); c.name += " (copy)"; db().feasts.unshift(c); save(); cur = null; go("#/feast/" + c.id); };
  App.actions.fRemove = function () { if (!confirm("Delete this menu?")) return; db().feasts = db().feasts.filter(function (f) { return f.id !== cur.id; }); cur = null; save(); go("#/feast"); };

  /* ======================================================== ASSISTANT */
  App.routes.ai = function (a, params) {
    var chat = db().chat, cfg = settings().ai, online = AI.onlineEnabled();
    var status = online ? '<span class="pill on">Online AI: ' + esc(cfg.provider === "gemini" ? "Gemini" : cfg.provider === "openai" ? "OpenAI" : "your server") + " + offline engine</span>" : '<span class="pill">Offline engine — works without internet</span>';
    var sugg = (chat.length && chat[chat.length - 1].reply && chat[chat.length - 1].reply.suggestions && chat[chat.length - 1].reply.suggestions.length ? chat[chat.length - 1].reply.suggestions : AI.defaultSuggestions());
    return '<div class="screen chat"><div class="chat-head">' + App.lotus("lotus") + '<div><h1 class="title">Bhoga AI Assistant</h1>' + status + '</div><a class="btn small" href="#/settings">AI settings</a></div>' +
      '<div class="msgs" id="msgs">' + (chat.length ? chat.map(msgHtml).join("") : '<div class="msg bot"><p>Hare Krishna! I can scale your recipes, convert measurements, plan feasts, make shopping lists and suggest what to cook. I answer in English, हिन्दी, Hinglish or नेपाली.</p><p class="muted small">Calculations always come from the app’s own engine. 📖 = from your book, 🧮 = calculated, 💡 = general suggestion (not from your book).</p></div>') + "</div>" +
      '<div class="sugg" id="sugg">' + sugg.map(function (s) { return '<button class="chip" data-act="askSugg">' + esc(s) + "</button>"; }).join("") + "</div>" +
      '<div class="composer"><textarea id="aiIn" rows="1" placeholder="Ask… e.g. Samosa for 3 batches / 150 भक्त के लिए प्रसाद" data-enter="aiSend">' + esc(params.q || "") + '</textarea><button class="btn pri" data-act="aiSend" aria-label="Send">➤</button></div>' +
      (chat.length ? '<div class="row center"><button class="btn small" data-act="aiClear">Clear conversation</button></div>' : "") + "</div>";
  };
  App.after.ai = function () { var m = $("#msgs"); if (m) m.scrollTop = m.scrollHeight; window.scrollTo(0, document.body.scrollHeight); };
  var SRC = { book: ["📖", "From your recipe book"], calc: ["🧮", "Calculated by the offline engine"], general: ["💡", "General cooking suggestion — not from your book"], missing: ["⚠", "Not in your recipe book"], app: ["🪷", "Bhoga Assistant"] };
  function msgHtml(m) {
    if (m.role === "user") return '<div class="msg me">' + esc(m.text) + "</div>";
    var r = m.reply || { blocks: [{ type: "text", text: m.text }] };
    var srcs = [];
    var body = r.blocks.map(function (b, bi) {
      if (b.type === "source") { if (srcs.indexOf(b.kind) < 0) srcs.push(b.kind); return ""; }
      if (b.type === "text") return "<p>" + esc(b.text) + "</p>";
      if (b.type === "warn") return '<div class="warn info">' + esc(b.text) + "</div>";
      if (b.type === "list") return "<ul>" + b.items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
      if (b.type === "actions") return '<div class="row">' + b.items.map(function (x) { return '<button class="btn small" data-act="' + (x.act === "ask" ? "askSugg" : "go") + '" data-arg="' + esc(x.arg) + '">' + esc(x.label) + "</button>"; }).join("") + "</div>";
      if (b.type === "ingredients") return '<div class="ai-card"><div class="ai-card-h"><b>' + esc(b.title) + '</b><small>' + esc(b.subtitle) + "</small></div>" + b.groups.map(function (g) { return "<h4>" + esc(g.title) + "</h4>" + g.items.map(function (i) { return '<div class="kv' + (i.flag ? " flagged" : "") + '"><span>' + esc(i.name) + (i.note ? ' <small class="muted">' + esc(i.note) + "</small>" : "") + "</span><b>" + esc(i.flag ? "—" : i.amount) + "</b></div>"; }).join(""); }).join("") +
        (b.warnings && b.warnings.length ? b.warnings.map(function (w) { return '<div class="warn info small">' + esc(w) + "</div>"; }).join("") : "") +
        '<div class="row">' + (b.recipeId ? '<button class="btn small" data-act="go" data-arg="#/r/' + esc(b.recipeId) + '">Open recipe</button>' : "") + '<button class="btn small" data-act="aiAddCard" data-arg="' + m.id + ":" + bi + '">Add to shopping list</button><button class="btn small" data-act="aiCopyCard" data-arg="' + m.id + ":" + bi + '">Copy</button></div></div>';
      if (b.type === "shopping") return '<div class="ai-card"><div class="ai-card-h"><b>Combined list</b></div>' + b.items.map(function (i) { return '<div class="kv"><span>' + esc(i.name) + "</span><b>" + esc(i.amount) + "</b></div>"; }).join("") + (b.loose.length ? '<p class="small">Also (no quantity): ' + esc(b.loose.join(", ")) + "</p>" : "") + '<div class="row"><button class="btn small" data-act="aiAddCard" data-arg="' + m.id + ":" + bi + '">Add all to shopping list</button><button class="btn small" data-act="aiCopyCard" data-arg="' + m.id + ":" + bi + '">Copy</button></div></div>';
      if (b.type === "yield") return '<div class="ai-card"><div class="ai-card-h"><b>' + esc(b.title) + '</b></div><p class="big-result small-big">' + esc(b.headline) + "</p><ul>" + b.items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul><p class="muted small">' + esc(b.note) + "</p></div>";
      if (b.type === "online") return '<div class="online">' + md(b.text) + "</div>" + (b.calls && b.calls.length ? '<details class="small"><summary>🧮 ' + b.calls.length + " calculation" + (b.calls.length > 1 ? "s" : "") + " done by the offline engine</summary>" + b.calls.map(function (c) { return "<div><code>" + esc(c.name) + "</code> " + esc(JSON.stringify(c.args)) + "</div>"; }).join("") + "</details>" : "");
      return "";
    }).join("");
    var label = r.engine === "online" ? '<div class="src">✨ Online AI · numbers via the offline engine</div>' : srcs.map(function (k) { var s = SRC[k] || SRC.app; return '<div class="src">' + s[0] + " " + s[1] + "</div>"; }).join("");
    return '<div class="msg bot">' + label + body + "</div>";
  }
  function md(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[-*•] (.*)$/gm, "<li>$1</li>").replace(/(<li>.*<\/li>\n?)+/g, function (m) { return "<ul>" + m + "</ul>"; }).replace(/\n{2,}/g, "<br><br>").replace(/\n/g, "<br>");
  }
  var busy = false;
  async function send(text) {
    text = String(text || "").trim(); if (!text || busy) return;
    busy = true;
    var chat = db().chat, hist = chat.slice(-10).map(function (m) { return { role: m.role, text: m.role === "user" ? m.text : plainReply(m.reply) }; });
    chat.push({ id: App.uid(), role: "user", text: text });
    var box = $("#msgs");
    if (box) { box.insertAdjacentHTML("beforeend", msgHtml(chat[chat.length - 1]) + '<div class="msg bot typing" id="typing">…</div>'); box.scrollTop = box.scrollHeight; window.scrollTo(0, document.body.scrollHeight); }
    var reply;
    try { reply = await AI.ask(text, hist); } catch (e) { reply = { blocks: [{ type: "warn", text: e.message }], suggestions: [] }; }
    chat.push({ id: App.uid(), role: "bot", reply: reply });
    db().chat = chat.slice(-60);
    save(); busy = false;
    if (location.hash.indexOf("#/ai") === 0) { if (location.hash !== "#/ai") history.replaceState(null, "", "#/ai"); App.render(); }
  }
  function plainReply(r) {
    if (!r) return "";
    return r.blocks.map(function (b) { return b.text || (b.type === "ingredients" ? b.title + ": " + b.groups.map(function (g) { return g.items.map(function (i) { return i.name + " " + i.amount; }).join(", "); }).join("; ") : b.type === "list" ? b.items.join("; ") : b.headline || ""); }).filter(Boolean).join("\n").slice(0, 1500);
  }
  App.actions.aiSend = function () { var el = $("#aiIn"); var v = el.value; el.value = ""; send(v); };
  App.actions.askSugg = function (el) { send(el.dataset.arg || el.textContent); };
  App.actions.aiClear = function () { db().chat = []; save(); App.render(); };
  function cardOf(arg) { var p = arg.split(":"), m = db().chat.filter(function (x) { return x.id === p[0]; })[0]; return m && m.reply.blocks[+p[1]]; }
  App.actions.aiAddCard = function (el) {
    var b = cardOf(el.dataset.arg); if (!b) return;
    var n = 0;
    if (b.type === "shopping") {
      n = App.addToShopping(b.items.map(function (i) { return { name: i.name, kind: "quantity", min: i.min, max: i.max, unit: i.unit }; }), "Assistant");
      n += App.addToShopping(b.loose.map(function (x) { return { name: x, kind: "asreq" }; }), "Assistant");
    } else {
      // re-scale from the recipe so units stay exact
      var r = b.recipeId ? App.recipeById(b.recipeId) : null;
      var d = AI.state.desired;
      if (r) { var sc = E.scaleRecipe(r, d || r.yield.qty); n = App.addToShopping(sc.groups.reduce(function (a, g) { return a.concat(g.items); }, []), r.name); }
      else n = App.addToShopping(b.groups.reduce(function (a, g) { return a.concat(g.items.map(function (i) { var q = E.parseQtyUnit(i.amount); return q && q.unit ? { name: i.name, kind: "quantity", min: q.min, max: q.max, unit: q.unit } : { name: i.name, kind: "asreq" }; })); }, []), b.title);
    }
    toast(n + " items added to the shopping list");
  };
  App.actions.aiCopyCard = function (el) {
    var b = cardOf(el.dataset.arg); if (!b) return;
    var L = b.type === "shopping" ? b.items.map(function (i) { return i.name + " – " + i.amount; }) : [b.title, b.subtitle].concat(b.groups.reduce(function (a, g) { return a.concat(["", g.title]).concat(g.items.map(function (i) { return "• " + i.name + " – " + i.amount; })); }, []));
    App.copyText(L.join("\n"));
  };
  // Enter to send / add
  document.addEventListener("keydown", function (ev) {
    var el = ev.target;
    if (ev.key === "Enter" && !ev.shiftKey && el.dataset && el.dataset.enter) { ev.preventDefault(); App.actions[el.dataset.enter](el); }
  });

  /* ========================================================= SETTINGS */
  App.routes.settings = function () {
    var s = settings(), d = s.devotional, ai = s.ai;
    var used = 0; try { used = (localStorage.getItem("bhoga-kitchen-db") || "").length; } catch (e) {}
    function sel(k, opts, v, attr) { return '<select data-in="set" data-k="' + k + '"' + (attr || "") + ">" + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === String(o[0]) ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>"; }
    return '<div class="screen"><h1 class="title">Settings</h1>' +
      '<div class="card-s"><h3 class="sec">Appearance</h3>' + field("Theme", sel("theme", [["auto", "Follow phone"], ["light", "Light"], ["dark", "Dark"]], s.theme)) + "</div>" +
      '<div class="card-s"><h3 class="sec">Measurements</h3>' + field("Show ingredients", sel("display", [["written", "As written in the recipe"], ["metric", "Grams and millilitres"], ["cups", "Cups and spoons"]], s.display)) +
        field("1 cup =", sel("cupMl", [[240, "240 ml"], [250, "250 ml"], [200, "200 ml"]], s.cupMl)) + field("Currency", sel("currency", [["INR", "INR ₹"], ["NPR", "NPR रू"]], s.currency)) + "</div>" +
      '<div class="card-s"><h3 class="sec">Devotional standard</h3><p class="muted small">These are configurable kitchen practices. Follow the standard of your own temple and senior devotees; the app does not give religious rulings.</p>' +
        '<label class="chk"><input type="checkbox" data-in="dev" data-k="noOnionGarlic"' + (d.noOnionGarlic ? " checked" : "") + "> Warn about onion and garlic</label>" +
        '<label class="chk"><input type="checkbox" data-in="dev" data-k="ekadashiEnabled"' + (d.ekadashiEnabled ? " checked" : "") + "> Show Ekadashi suitability</label>" +
        '<label class="chk"><input type="checkbox" data-in="dev" data-k="cheeseNote"' + (d.cheeseNote ? " checked" : "") + "> Remind to check cheese is rennet-free</label>" +
        field("Avoid on Ekadashi (comma separated)", '<textarea rows="3" data-in="dev" data-k="ekadashiAvoid">' + esc(d.ekadashiAvoid.join(", ")) + "</textarea>") +
        field("Never in bhoga (comma separated)", '<textarea rows="2" data-in="dev" data-k="forbidden">' + esc(d.forbidden.join(", ")) + "</textarea>") +
        field("Onion/garlic words (comma separated)", '<textarea rows="2" data-in="dev" data-k="onionGarlic">' + esc(d.onionGarlic.join(", ")) + "</textarea>") +
        field("Temple / kitchen name", '<input data-in="dev" data-k="templeName" value="' + esc(d.templeName || "") + '">') +
        field("General bhoga offering note", '<textarea rows="3" data-in="dev" data-k="offeringNote">' + esc(d.offeringNote) + "</textarea>") + "</div>" +
      '<div class="card-s"><h3 class="sec">Bhoga AI — online (optional)</h3><p class="small">All calculations work offline. Online AI only adds free conversation. It needs your own API key with API credit — a ChatGPT, Gemini or Claude app subscription does not include API credit.</p>' +
        field("Provider", sel("ai.provider", [["off", "Off (offline engine only)"], ["gemini", "Google Gemini"], ["openai", "OpenAI"], ["custom", "My own server (OpenAI-compatible)"]], ai.provider)) +
        (ai.provider !== "off" ? field("Model", '<input data-in="set" data-k="ai.model" value="' + esc(ai.model) + '" placeholder="' + (ai.provider === "gemini" ? "gemini-2.5-flash" : "gpt-4.1-mini") + '">') +
          (ai.provider === "custom" ? field("Server address (https://…/v1)", '<input data-in="set" data-k="ai.endpoint" value="' + esc(ai.endpoint) + '" placeholder="https://your-server.example/v1">') : "") +
          field("API key" + (ai.provider === "custom" ? " (if your server needs one)" : ""), '<input type="password" autocomplete="off" data-in="set" data-k="ai.key" value="' + esc(ai.key) + '" placeholder="Paste your key">') +
          '<p class="muted small">The key is stored only on this phone, is never put in backups or shared files, and is sent only to the provider over HTTPS. Use a restricted key with a spending limit. For a shared temple phone, prefer your own server so no key is on the device.</p>' +
          '<div class="row"><button class="btn" data-act="aiTest">Test connection</button><button class="btn" data-act="aiForget">Remove key</button></div><div id="aiTestRes"></div>' : "") + "</div>" +
      '<div class="card-s"><h3 class="sec">Cooking mode</h3><label class="chk"><input type="checkbox" data-in="set" data-k="keepAwake"' + (s.keepAwake ? " checked" : "") + "> Keep the screen on while cooking</label></div>" +
      '<div class="card-s"><h3 class="sec">Backup &amp; restore</h3><p class="small">Saves your edits, own recipes, notes, favourites, menus, lists, prices and measurements (not the API key). Book recipes are always inside the app.</p>' +
        '<div class="row"><button class="btn pri" data-act="backup">Export backup</button><label class="btn">Restore (merge)<input type="file" accept=".json,application/json" data-in="restore" data-mode="merge" hidden></label><label class="btn">Restore (replace)<input type="file" accept=".json,application/json" data-in="restore" data-mode="replace" hidden></label></div>' +
        '<p class="muted small">Data on this phone: ' + Math.round(used / 1024) + " KB · " + S.list().length + " recipes · " + db().feasts.length + " menus</p></div>" +
      '<div class="card-s"><h3 class="sec">Recipe book</h3><div class="row"><button class="btn" data-act="go" data-arg="#/book">Open the printed book</button></div></div>' +
      '<div class="card-s"><h3 class="sec">Contact</h3><p class="small">Message us directly on WhatsApp: <b>+977 98219 98048</b></p><div class="row"><button class="btn wa-btn" data-act="whatsapp"><svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M16 2.5C8.5 2.5 2.5 8.4 2.5 15.8c0 2.5.7 4.9 2 7L2.6 29.5l6.9-1.9c2 1.1 4.3 1.7 6.5 1.7 7.5 0 13.5-5.9 13.5-13.3S23.5 2.5 16 2.5z"/></svg> Message on WhatsApp</button></div></div>' +
      '<div class="card-s"><h3 class="sec">Software update</h3><div class="row"><button class="btn" data-act="openUpdate">Check for updates…</button></div></div>' +
      '<p class="muted small center">Bhoga Recipes · Kamala Lochana Dasa · Smart Kitchen 2.0</p></div>';
  };
  App.inputs.set = function (el) {
    var k = el.dataset.k, v = el.type === "checkbox" ? el.checked : el.value;
    if (k === "cupMl") v = +v;
    var parts = k.split("."), o = settings();
    while (parts.length > 1) o = o[parts.shift()];
    o[parts[0]] = v; save();
    if (k === "theme") App.applyTheme();
    if (k === "ai.provider") { var y = window.scrollY; App.render(); window.scrollTo(0, y); }
    if (k === "display") App.ui.mode = null;
  };
  App.inputs.dev = function (el) {
    var d = settings().devotional, k = el.dataset.k;
    d[k] = el.type === "checkbox" ? el.checked : /Avoid|forbidden|onionGarlic/.test(k) ? el.value.split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean) : el.value;
    clearTimeout(App._dt); App._dt = setTimeout(save, 400);
  };
  App.actions.aiTest = async function () {
    var out = $("#aiTestRes"); out.innerHTML = '<p class="muted">Testing…</p>';
    try { var r = await AI.ask("Say hello in one short sentence and mention the Bhoga Recipes app.", []); var on = r.blocks.filter(function (b) { return b.type === "online"; })[0]; out.innerHTML = on ? '<div class="warn ok">Connected ✓ — ' + esc(on.text.slice(0, 160)) + "</div>" : '<div class="warn bad">' + esc((r.blocks.filter(function (b) { return b.type === "warn"; })[0] || { text: "Not connected." }).text) + "</div>"; }
    catch (e) { out.innerHTML = '<div class="warn bad">' + esc(e.message) + "</div>"; }
  };
  App.actions.aiForget = function () { settings().ai.key = ""; save(); App.render(); toast("API key removed from this phone"); };
  App.actions.backup = function () { var d = new Date().toISOString().slice(0, 10); App.shareFile("bhoga-backup-" + d + ".json", S.exportJSON()); };
  App.inputs.restore = function (el) {
    var f = el.files && el.files[0]; if (!f) return;
    var mode = el.dataset.mode;
    if (mode === "replace" && !confirm("Replace all your app data with this backup? (Your current data is kept as an internal safety copy.)")) return;
    f.text().then(function (t) { try { var err = S.importJSON(t, mode); toast(err || "Backup restored", 4000); App.applyTheme(); App.render(); } catch (e) { toast(e.message, 5000); } });
  };
  App.actions.openUpdate = function () { if (window.BhogaSettings) window.BhogaSettings.open(); };

  S.onChange(function () { if (AI && AI.resetKnown) AI.resetKnown(); });
})(window.BhogaApp, window.BhogaEngine, window.BhogaStore, window.BhogaAI);
