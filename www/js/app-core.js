/* Bhoga Smart Kitchen — app core: helpers, navigation, recipes, recipe page, editor, cooking mode. */
var BhogaApp = (function (E, S) {
  "use strict";
  var App = { routes: {}, actions: {}, inputs: {}, ui: { q: "", filter: "all", desired: {}, checked: {}, mode: null, open: {} } };
  var K = function () { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Kitchen; };
  App.K = K;

  /* ------------------------------------------------------------- helpers */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function db() { return S.db; }
  function settings() { return S.db.settings; }
  function ctx() { return { cupMl: settings().cupMl, custom: S.db.conversions }; }
  function money(v) { var c = settings().currency; return (c === "NPR" ? "रू " : "₹ ") + (v >= 100 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(2)); }
  function toast(msg, ms) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("on"); }, ms || 2600);
  }
  function save() { var err = S.persist(); if (err) toast(err, 5000); }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function copyText(text) {
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(fallback); else fallback();
    toast("Copied");
  }
  function shareText(text, title) {
    var k = K();
    if (k && k.shareText) return k.shareText({ text: text, title: title || "Bhoga Recipes" }).catch(function () { copyText(text); });
    if (navigator.share) return navigator.share({ title: title, text: text }).catch(function () {});
    copyText(text);
  }
  // Opens an https link outside the app (WhatsApp, maps…). Uses the native intent when available.
  function openExternal(url) {
    var k = K();
    if (k && k.openUrl) return k.openUrl({ url: url }).catch(function () { window.open(url, "_blank"); });
    window.open(url, "_blank");
  }
  App.openExternal = openExternal;
  var WA_NUMBER = "9779821998048";
  App.actions.whatsapp = function () {
    openExternal("https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent("Hare Krishna, I am using the Bhoga Recipes app."));
  };
  function shareFile(name, text, mime) {
    var k = K();
    if (k && k.shareFile) return k.shareFile({ name: name, text: text, mime: mime || "application/json" }).catch(function (e) { toast(e.message || "Could not share"); });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: mime || "application/json" })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function printNow(name) {
    var k = K();
    setTimeout(function () {
      if (k && k.print) k.print({ name: name || "Bhoga Recipes" }).catch(function (e) { toast(e.message); });
      else window.print();
    }, 250);
  }
  function lotus(cls) {
    return '<svg class="' + (cls || "lotus") + '" viewBox="0 0 64 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">' +
      '<path d="M32 4c5 7 5 17 0 26-5-9-5-19 0-26z"/><path d="M32 30c-3-9-10-15-19-16 1 9 8 15 19 16z"/><path d="M32 30c3-9 10-15 19-16-1 9-8 15-19 16z"/>' +
      '<path d="M32 31c-8-2-17-1-25 3 8 3 17 3 25-3z"/><path d="M32 31c8-2 17-1 25 3-8 3-17 3-25-3z"/><path d="M14 37h36"/></g></svg>';
  }
  App.$ = $; App.$$ = $$; App.esc = esc; App.uid = uid; App.toast = toast; App.save = save; App.go = go; App.ctx = ctx; App.money = money;
  App.copyText = copyText; App.shareText = shareText; App.shareFile = shareFile; App.printNow = printNow; App.lotus = lotus;

  function yieldOptions(sel) {
    return Object.keys(E.YIELD_UNITS).map(function (u) { return '<option value="' + u + '"' + (u === sel ? " selected" : "") + ">" + u + "</option>"; }).join("");
  }
  App.yieldOptions = yieldOptions;
  var UNIT_CHOICES = [["g", "grams"], ["kg", "kilograms"], ["mg", "milligrams"], ["ml", "millilitres"], ["l", "litres"], ["cup", "cups"], ["tbsp", "tablespoons"], ["tsp", "teaspoons"], ["pcs", "pieces"], ["pinch", "pinches"], ["drop", "drops"]];
  App.unitOptions = function (sel, extra) {
    return UNIT_CHOICES.concat(extra || []).map(function (u) { return '<option value="' + u[0] + '"' + (u[0] === sel ? " selected" : "") + ">" + u[1] + "</option>"; }).join("");
  };

  /* --------------------------------------------------------- recipe data */
  function recipeById(id) {
    if (id && id.indexOf("feast-25#") === 0) {
      var f = S.get("feast-25"), t = id.split("#")[1];
      var g = f && f.groups.filter(function (x) { return x.title === t; })[0];
      return g ? { id: id, name: g.title + " (Food for 25)", category: "Feast", emoji: "🍛", yield: f.yield, groups: [g], stepGroups: [], source: "book", isSection: true, times: {} } : null;
    }
    return S.get(id);
  }
  App.recipeById = recipeById;
  function desiredFor(r) { var d = App.ui.desired[r.id]; return d != null && d > 0 ? d : r.yield.qty; }
  App.desiredFor = desiredFor;
  function displayMode() { return App.ui.mode || settings().display || "written"; }
  App.displayMode = displayMode;

  function devBadges(r, small) {
    var c = E.devotionalCheck(r, settings().devotional), out = [];
    if (c.forbidden.length) out.push('<span class="badge bad">Not vegetarian: ' + esc(c.forbidden.join(", ")) + "</span>");
    if (c.onionGarlic.length) out.push('<span class="badge bad">Contains ' + esc(c.onionGarlic.join(", ")) + "</span>");
    if (settings().devotional.ekadashiEnabled) {
      if (c.ekadashiOk) out.push('<span class="badge ok">Ekadashi ✓</span>');
      else if (!small) out.push('<span class="badge muted" title="' + esc(c.ekadashi.join(", ")) + '">Not for Ekadashi</span>');
    }
    if (c.cheese && !small) out.push('<span class="badge muted">Check cheese is rennet-free</span>');
    (r.tags || []).forEach(function (t) { out.push('<span class="badge tag">' + esc(t) + "</span>"); });
    return out.join("");
  }
  App.devBadges = devBadges;

  function thumb(r, cls) {
    if (r.image) return '<div class="' + (cls || "thumb") + ' img" style="background-image:url(' + esc(r.image) + ')"></div>';
    return '<div class="' + (cls || "thumb") + '"><span>' + esc(r.emoji || "🍽️") + "</span></div>";
  }

  /* ------------------------------------------------------------ recipes */
  App.routes.recipes = function () {
    var all = S.list(), q = App.ui.q, f = App.ui.filter;
    var list = q ? E.searchRecipes(all, q) : all.slice();
    if (f === "fav") list = list.filter(function (r) { return S.isFav(r.id); });
    else if (f === "recent") { var ids = db().recent.map(function (x) { return x.id; }); list = ids.map(function (id) { return list.filter(function (r) { return r.id === id; })[0]; }).filter(Boolean); }
    else if (f === "ekadashi") list = list.filter(function (r) { return E.devotionalCheck(r, settings().devotional).ekadashiOk; });
    else if (f === "mine") list = list.filter(function (r) { return r.source === "user"; });
    else if (f.indexOf("cat:") === 0) list = list.filter(function (r) { return r.category === f.slice(4); });
    var cats = []; all.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    var chips = [["all", "All"], ["fav", "★ Favourites"], ["recent", "Recently cooked"], ["ekadashi", "Ekadashi"], ["mine", "My recipes"]].concat(cats.map(function (c) { return ["cat:" + c, c]; }));
    var cook = db().cooking, resume = "";
    if (cook && recipeById(cook.id)) resume = '<button class="resume" data-act="go" data-arg="#/cook/' + esc(cook.id) + '">▶ Continue cooking <b>' + esc(recipeById(cook.id).name) + "</b> — step " + (cook.step + 1) + "</button>";
    return '<div class="screen">' +
      '<div class="hero-search">' + lotus("lotus big") +
        '<input type="search" id="q" placeholder="Search recipe or ingredient (maida, paneer…)" value="' + esc(q) + '" data-in="search" autocomplete="off">' +
      "</div>" + resume +
      '<div class="chips">' + chips.map(function (c) { return '<button class="chip' + (f === c[0] ? " on" : "") + '" data-act="filter" data-arg="' + esc(c[0]) + '">' + esc(c[1]) + "</button>"; }).join("") + "</div>" +
      '<div class="cards">' + (list.length ? list.map(card).join("") : '<div class="empty">' + lotus("lotus big") + "<p>No recipes found.</p></div>") + "</div>" +
      '<div class="row center"><button class="btn pri big" data-act="go" data-arg="#/edit/new">＋ New recipe</button><label class="btn big">Import recipe<input type="file" accept=".json,application/json" data-in="importRecipe" hidden></label></div>' +
      "</div>";
  };
  function card(r) {
    var y = r.yield, nIng = E.allIngredients(r).length;
    return '<a class="rcard" href="#/r/' + esc(r.id) + '">' + thumb(r) +
      '<div class="rc-body"><div class="rc-cat">' + esc(r.category || "") + (r.source === "user" ? " · My recipe" : r.edited ? " · Edited" : "") + "</div>" +
      '<div class="rc-name">' + esc(r.name) + (S.isFav(r.id) ? ' <span class="star">★</span>' : "") + "</div>" +
      '<div class="rc-meta">' + E.fmtNum(y.qty, 2) + " " + esc(E.yieldName(y, y.qty)) + " · " + nIng + " ingredients</div>" +
      '<div class="rc-badges">' + devBadges(r, true) + "</div></div></a>";
  }
  App.inputs.search = function (el) {
    App.ui.q = el.value;
    var pos = el.selectionStart;
    render();
    var n = $("#q"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }
  };
  App.actions.filter = function (el) { App.ui.filter = el.dataset.arg; render(); };
  App.actions.go = function (el) { go(el.dataset.arg); };
  App.inputs.importRecipe = function (el) {
    var f = el.files && el.files[0]; if (!f) return;
    f.text().then(function (t) { try { var r = S.importRecipe(t); toast("Imported " + r.name); go("#/r/" + r.id); } catch (e) { toast(e.message, 4000); } });
  };

  /* --------------------------------------------------------- recipe page */
  function quickButtons(r) {
    var y = r.yield, q = y.qty, set;
    if (y.unit === "devotees" || y.unit === "servings" || y.unit === "plates") set = [10, 25, 50, 100, 150, 250, 500];
    else if (y.unit === "batches") set = [0.5, 1, 2, 3, 5, 10];
    else if (y.unit === "kg" || y.unit === "litres") set = [0.5, 1, 2, 5, 10, 25];
    else set = [q / 2, q, q * 2, q * 4, 10, 50, 100];
    var seen = {};
    return set.filter(function (v) { var k = E.fmtNum(v, 2); if (seen[k] || !(v > 0)) return false; seen[k] = 1; return true; })
      .map(function (v) { return '<button class="qb' + (Math.abs(desiredFor(r) - v) < 1e-9 ? " on" : "") + '" data-act="setDesired" data-arg="' + v + '">' + E.fmtNum(v, 2) + "</button>"; }).join("");
  }

  function ingredientRows(r, scaled, opts) {
    opts = opts || {};
    var checks = App.ui.checked[r.id] || {}, mode = displayMode(), c = ctx();
    return scaled.groups.map(function (g) {
      return '<div class="ing-group"><h4>' + esc(g.title) + "</h4>" + g.items.map(function (s) {
        var d = E.displayIngredient(s, mode, c), id = s.ref.id;
        var meta = [];
        if (s.optional) meta.push("optional");
        if (s.note) meta.push(esc(s.note));
        if (d.source) meta.push('<span class="approx" title="' + esc(d.note) + '">≈ ' + esc(d.source === "custom" ? "your measure" : d.source === "recipe" ? "recipe's own weight" : "approx. reference") + "</span>");
        s.warn.forEach(function (w) { meta.push('<span class="w">' + esc(w) + "</span>"); });
        if (s.kind === "unspecified") meta.push('<span class="flag">' + esc(s.flags[0] || "No quantity in the book") + "</span>");
        else s.flags.forEach(function (f) { meta.push('<span class="flag">' + esc(f) + "</span>"); });
        var amt = s.kind === "unspecified" ? '<span class="nq">—</span>' : esc(d.text);
        return '<label class="ing' + (checks[id] ? " done" : "") + (s.kind === "info" ? " info" : "") + '">' +
          (opts.noCheck ? "" : '<input type="checkbox" data-in="checkIng" data-rid="' + esc(r.id) + '" data-id="' + esc(id) + '"' + (checks[id] ? " checked" : "") + ">") +
          '<span class="i-name">' + esc(s.name) + "</span>" + '<span class="i-amt">' + amt + "</span>" +
          (meta.length ? '<span class="i-meta">' + meta.join(" · ") + "</span>" : "") + "</label>";
      }).join("") + "</div>";
    }).join("");
  }
  App.ingredientRows = ingredientRows;

  function modeSeg() {
    var m = displayMode();
    return '<div class="seg" role="group" aria-label="Units">' + [["written", "As written"], ["metric", "g / ml"], ["cups", "Cups / spoons"]].map(function (x) {
      return '<button class="' + (m === x[0] ? "on" : "") + '" data-act="mode" data-arg="' + x[0] + '">' + x[1] + "</button>";
    }).join("") + "</div>";
  }
  App.modeSeg = modeSeg;

  App.routes.r = function (id) {
    var r = recipeById(id);
    if (!r) return notFound();
    var desired = desiredFor(r), sc = E.scaleRecipe(r, desired), y = r.yield;
    var cues = E.extractCues(r), t = r.times || {};
    var steps = (r.stepGroups || []).map(function (g) {
      return '<h3 class="sec">' + esc(g.title) + '</h3><ol class="steps">' + g.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>";
    }).join("");
    var cueRows = [];
    var temps = cues.temps.filter(function (x) { return x.step != null; });
    if (t.temp) cueRows.push(["Cooking temperature", esc(t.temp)]);
    else if (temps.length) cueRows.push(["Cooking temperature", temps.map(function (x) { return "<b>" + esc(x.text) + "</b> <small>(step " + (x.step + 1) + ")</small>"; }).join(", ")]);
    var cook = cues.times.filter(function (x) { return x.kind === "cook"; }), rest = cues.times.filter(function (x) { return x.kind === "rest"; });
    if (t.prepMin) cueRows.push(["Preparation time", t.prepMin + " min"]);
    if (t.cookMin) cueRows.push(["Cooking time", t.cookMin + " min"]);
    else if (cook.length) cueRows.push(["Cooking time", cook.map(function (x) { return esc(x.text) + (x.step != null ? " <small>(step " + (x.step + 1) + ")</small>" : ""); }).join(", ")]);
    if (t.restMin) cueRows.push(["Resting time", t.restMin + " min"]);
    else if (rest.length) cueRows.push(["Resting time", rest.map(function (x) { return esc(x.text) + (x.step != null ? " <small>(step " + (x.step + 1) + ")</small>" : ""); }).join(", ")]);
    var warnings = sc.warnings.map(function (w) { return '<div class="warn ' + w.level + '">' + esc(w.text) + "</div>"; }).join("") +
      (r.warnings || []).map(function (w) { return '<div class="warn important">⚠ ' + esc(w.text) + (w.step != null ? " <small>(step " + (w.step + 1) + ")</small>" : "") + "</div>"; }).join("");
    var cost = E.recipeCost(sc, db().prices, ctx()), costHtml = "";
    if (cost.lines.length) {
      var per = desired > 0 ? cost.total / desired : 0;
      costHtml = '<div class="card-s"><h3 class="sec">Estimated cost</h3><div class="kv"><span>Total for ' + E.fmtNum(desired, 2) + " " + esc(E.yieldName(y, desired)) + "</span><b>" + money(cost.total) + '</b></div><div class="kv"><span>Per ' + esc(E.yieldName(y, 1)) + "</span><b>" + money(per) + "</b></div>" +
        (cost.missing.length ? '<p class="muted small">No price yet for: ' + esc(cost.missing.join(", ")) + "</p>" : "") + '<button class="btn small" data-act="go" data-arg="#/calc/cost">Edit prices</button></div>';
    }
    var hist = db().history[r.id] || [];
    var offering = r.offering || settings().devotional.offeringNote;
    var orig = r.bookText ? bookTextHtml(r.bookText) : "";
    return '<div class="screen recipe">' +
      '<div class="r-hero">' + thumb(r, "r-img") + '<div class="r-title"><div class="rc-cat">' + esc(r.category || "") + (r.source === "user" ? " · My recipe" : r.edited ? " · Edited (book original kept)" : r.addedIn ? " · Added in " + r.addedIn : " · From the book") + "</div><h1>" + esc(r.name) + "</h1>" +
        '<div class="rc-badges">' + devBadges(r) + "</div></div>" +
        (r.isSection ? "" : '<button class="fav' + (S.isFav(r.id) ? " on" : "") + '" data-act="fav" data-arg="' + esc(r.id) + '" aria-label="Favourite">★</button>') + "</div>" +

      '<div class="card-s yieldbox"><div class="yb-top"><div><div class="muted small">Original yield</div><b>' + E.fmtNum(y.qty, 3) + " " + esc(E.yieldName(y, y.qty)) + "</b>" + (y.confirmed ? "" : ' <span class="flag">set real yield</span>') + "</div>" +
        (r.isSection ? "" : '<button class="btn small" data-act="go" data-arg="#/edit/' + esc(r.id) + '">Edit yield</button>') + "</div>" +
        (y.from ? '<div class="muted small">' + esc(y.from) + "</div>" : "") +
        '<div class="stepper"><button class="round" data-act="bump" data-arg="-1" aria-label="Less">−</button>' +
        '<input type="number" inputmode="decimal" min="0" step="any" id="desired" value="' + E.fmtNum(desired, 3) + '" data-in="desired" data-rid="' + esc(r.id) + '">' +
        '<span class="unit">' + esc(E.yieldName(y, desired)) + '</span><button class="round" data-act="bump" data-arg="1" aria-label="More">＋</button></div>' +
        '<div class="quick">' + quickButtons(r) + "</div>" +
        '<div class="yb-foot"><span class="factor">×' + E.fmtNum(sc.factor, 3) + "</span>" +
        '<button class="btn small" data-act="resetDesired" data-arg="' + esc(r.id) + '">Reset to original</button>' +
        (r.isSection ? "" : '<button class="btn small" data-act="saveScaled" data-arg="' + esc(r.id) + '">Save as new recipe</button>') + "</div></div>" +

      warnings +
      '<div class="ing-head"><h2 class="sec">Ingredients</h2>' + modeSeg() + "</div>" +
      '<div class="ings">' + (sc.groups.length ? ingredientRows(r, sc) : '<p class="muted">No ingredients.</p>') + "</div>" +

      '<div class="actions">' +
        act("copyIng", "📋", "Copy ingredients") + act("share", "↗", "Share") + act("whatsapp", "🟢", "WhatsApp") + act("addList", "🛒", "Add to shopping list") +
        (r.isSection ? "" : act("cook", "👩‍🍳", "Start cooking") + act("askAI", "✨", "Ask AI") + act("pdf", "📄", "PDF") + act("edit", "✎", "Edit") + act("dup", "⧉", "Duplicate") + act("exportRecipe", "⤓", "Export")) +
      "</div>" +

      (cueRows.length ? '<div class="card-s cues">' + cueRows.map(function (c) { return '<div class="kv"><span>' + c[0] + "</span><span>" + c[1] + "</span></div>"; }).join("") + '<p class="muted small">Temperatures and times are not multiplied when you scale.</p></div>' : "") +
      (steps ? '<h2 class="sec">Method</h2>' + steps : "") +
      (r.table ? '<h3 class="sec">' + esc(r.table.title) + '</h3><table class="tbl"><tr><th>Item</th><th>Oil temperature</th><th>Frying time</th></tr>' + r.table.rows.map(function (row) { return "<tr><td>" + esc(row[0]) + "</td><td>" + esc(row[1]) + "</td><td>" + esc(row[2]) + "</td></tr>"; }).join("") + "</table>" : "") +
      (r.note ? '<div class="note"><b>Note:</b> ' + esc(r.note) + "</div>" : "") +
      (r.missing ? '<div class="nib"><b>Not in the book:</b> ' + esc(r.missing) + "</div>" : "") +
      '<div class="card-s offering"><h3 class="sec">' + lotus("lotus inline") + " Bhoga offering notes</h3><p>" + esc(offering) + "</p>" + (r.offering ? "" : '<p class="muted small">General note from Settings → Devotional standard (configurable for your temple).</p>') + "</div>" +
      costHtml +
      (r.isSection ? "" : '<div class="card-s"><h3 class="sec">My notes</h3><textarea rows="3" data-in="note" data-rid="' + esc(r.id) + '" placeholder="Your own notes for this recipe">' + esc(db().notes[r.id] || "") + "</textarea></div>") +
      (orig ? '<details class="card-s"><summary>Original text in the book</summary>' + orig + "</details>" : "") +
      (hist.length ? '<details class="card-s"><summary>Version history (' + hist.length + ')</summary><ul class="hist">' + hist.map(function (h, i) { return "<li>" + esc(h.at.slice(0, 16).replace("T", " ")) + " — " + esc(h.why) + ' <button class="btn small" data-act="restore" data-arg="' + i + '" data-rid="' + esc(r.id) + '">Restore</button></li>'; }).join("") + "</ul></details>" : "") +
      (r.source === "book" && r.edited ? '<div class="row"><button class="btn" data-act="revert" data-arg="' + esc(r.id) + '">Reset to book version</button></div>' : "") +
      (r.source === "user" ? '<div class="row"><button class="btn danger" data-act="delete" data-arg="' + esc(r.id) + '">Delete recipe</button></div>' : "") +
      "</div>";
    function act(a, icon, label) { return '<button class="actbtn" data-act="' + a + '" data-arg="' + esc(r.id) + '"><span>' + icon + "</span>" + label + "</button>"; }
  };
  function bookTextHtml(bt) {
    var h = [];
    function ul(title, list) { if (list && list.length) h.push("<h4>" + esc(title) + "</h4><ul>" + list.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"); }
    if (bt.sections) bt.sections.forEach(function (s) { ul(s.title, s.items); });
    ul("Ingredients", bt.ingredients); ul("Syrup", bt.syrup); ul("Masala", bt.masala);
    if (bt.filling) ul(bt.filling.title, bt.filling.ingredients);
    return h.join("");
  }
  function notFound() { return '<div class="screen"><div class="empty">' + lotus("lotus big") + '<p>Recipe not found.</p><button class="btn" data-act="go" data-arg="#/recipes">Back to recipes</button></div></div>'; }

  function currentRecipe() { var m = location.hash.match(/^#\/r\/([^?]+)/); return m ? recipeById(decodeURIComponent(m[1])) : null; }
  function setDesired(r, v, rerender) {
    App.ui.desired[r.id] = v;
    if (rerender !== false) {
      var pos = document.activeElement && document.activeElement.id === "desired";
      var scroll = window.scrollY; render(); window.scrollTo(0, scroll);
      if (pos) { var el = $("#desired"); el.focus(); var l = el.value.length; try { el.setSelectionRange(l, l); } catch (e) {} }
    }
  }
  App.inputs.desired = function (el) {
    var r = recipeById(el.dataset.rid), v = E.parseNumber(el.value);
    if (v == null || v < 0) return; // keep typing; do not recalculate on invalid input
    App.ui.desired[r.id] = v;
    // instant update of ingredients only (keeps keyboard open)
    var sc = E.scaleRecipe(r, v);
    $(".ings").innerHTML = ingredientRows(r, sc);
    $(".factor").textContent = "×" + E.fmtNum(sc.factor, 3);
    $(".stepper .unit").textContent = E.yieldName(r.yield, v);
    $$(".quick .qb").forEach(function (b) { b.classList.toggle("on", Math.abs(+b.dataset.arg - v) < 1e-9); });
    $$(".warn.review,.warn.capacity,.warn.info").forEach(function (w) { w.remove(); });
    var anchor = $(".ing-head");
    sc.warnings.forEach(function (w) { var d = document.createElement("div"); d.className = "warn " + w.level; d.textContent = w.text; anchor.parentNode.insertBefore(d, anchor); });
  };
  App.actions.setDesired = function (el) { var r = currentRecipe(); if (r) setDesired(r, +el.dataset.arg); };
  App.actions.bump = function (el) {
    var r = currentRecipe(); if (!r) return;
    var d = desiredFor(r), step = r.yield.unit === "batches" || r.yield.unit === "kg" || r.yield.unit === "litres" ? 0.5 : d >= 100 ? 10 : d >= 20 ? 5 : 1;
    setDesired(r, Math.max(step, Math.round((d + step * +el.dataset.arg) / step) * step));
  };
  App.actions.resetDesired = function (el) { var r = recipeById(el.dataset.arg); delete App.ui.desired[r.id]; App.ui.checked[r.id] = {}; render(); toast("Back to the original yield"); };
  App.actions.mode = function (el) { App.ui.mode = el.dataset.arg; var s = window.scrollY; render(); window.scrollTo(0, s); };
  App.inputs.checkIng = function (el) {
    var m = App.ui.checked[el.dataset.rid] || (App.ui.checked[el.dataset.rid] = {});
    m[el.dataset.id] = el.checked; el.closest(".ing").classList.toggle("done", el.checked);
    if (db().cooking && db().cooking.id === el.dataset.rid) { db().cooking.checks = m; save(); }
  };
  App.actions.fav = function (el) { S.toggleFav(el.dataset.arg); el.classList.toggle("on"); toast(S.isFav(el.dataset.arg) ? "Added to favourites" : "Removed from favourites"); };
  App.inputs.note = function (el) { db().notes[el.dataset.rid] = el.value; clearTimeout(App._nt); App._nt = setTimeout(save, 400); };

  function textFor(r, opts) { return E.recipeText(r, E.scaleRecipe(r, desiredFor(r)), displayMode(), ctx(), opts); }
  App.actions.copyIng = function (el) { var r = recipeById(el.dataset.arg); copyText(textFor(r, { steps: false })); };
  App.actions.share = function (el) { var r = recipeById(el.dataset.arg); shareText(textFor(r), r.name); };
  App.actions.whatsapp = function (el) { var r = recipeById(el.dataset.arg); shareText(textFor(r, { whatsapp: true }), r.name); };
  App.actions.addList = function (el) {
    var r = recipeById(el.dataset.arg), sc = E.scaleRecipe(r, desiredFor(r));
    var n = App.addToShopping(sc.groups.reduce(function (a, g) { return a.concat(g.items); }, []), r.name);
    toast(n + " items added to the shopping list");
  };
  App.actions.cook = function (el) { go("#/cook/" + el.dataset.arg); };
  App.actions.askAI = function (el) {
    var r = recipeById(el.dataset.arg);
    if (window.BhogaAI) { BhogaAI.state.recipeId = r.id; BhogaAI.state.desired = desiredFor(r); }
    go("#/ai?q=" + encodeURIComponent(r.name + " for " + E.fmtNum(desiredFor(r), 2) + " " + (r.yield.unit === "custom" ? r.yield.label : r.yield.unit)));
  };
  App.actions.edit = function (el) { go("#/edit/" + el.dataset.arg); };
  App.actions.dup = function (el) { var r = S.duplicate(el.dataset.arg); if (r) { toast("Duplicated"); go("#/r/" + r.id); } };
  App.actions.exportRecipe = function (el) { var r = recipeById(el.dataset.arg); shareFile(r.name.replace(/[^A-Za-z0-9]+/g, "-") + ".bhoga.json", S.exportRecipe(r.id)); };
  App.actions.saveScaled = function (el) {
    var r = recipeById(el.dataset.arg), d = desiredFor(r), sc = E.scaleRecipe(r, d);
    var copy = S.clone(r);
    copy.id = S.newId(r.name + " " + E.fmtNum(d, 2)); copy.source = "user"; copy.basedOn = r.id; delete copy.edited; copy.createdAt = null;
    copy.name = r.name + " (" + E.fmtNum(d, 2) + " " + E.yieldName(r.yield, d) + ")";
    copy.yield = { qty: d, unit: r.yield.unit, label: r.yield.label, confirmed: r.yield.confirmed, from: "Scaled ×" + E.fmtNum(sc.factor, 3) + " from " + r.name };
    copy.groups = sc.groups.map(function (g) {
      return { title: g.title, items: g.items.map(function (s) {
        var i = S.clone(s.ref);
        if (s.kind === "quantity" && s.scaled) {
          i.min = s.min; i.max = s.max;
          i.original = s.name + " – " + E.fmtAmount(s.min, s.max, s.unit) + (s.note ? " (" + s.note + ")" : "") + "  [scaled from: " + s.ref.original + "]";
          i.alt = [];
        }
        return i;
      }) };
    });
    delete copy.bookText;
    S.saveRecipe(copy, "Saved scaled copy");
    toast("Saved as a new recipe"); go("#/r/" + copy.id);
  };
  App.actions.revert = function (el) { if (confirm("Reset to the book version? Your edited version stays in Version history.")) { S.revertToBook(el.dataset.arg); render(); toast("Book version restored"); } };
  App.actions.restore = function (el) { if (confirm("Restore this version? The current version is kept in history.")) { S.restoreVersion(el.dataset.rid, +el.dataset.arg); render(); toast("Restored"); } };
  App.actions["delete"] = function (el) { var r = recipeById(el.dataset.arg); if (confirm("Delete \"" + r.name + "\"? It stays in version history if you recreate a recipe with the same id, and in any backup you exported.")) { S.deleteRecipe(r.id); go("#/recipes"); toast("Deleted"); } };
  App.actions.pdf = function (el) {
    var r = recipeById(el.dataset.arg), sc = E.scaleRecipe(r, desiredFor(r)), mode = displayMode(), c = ctx();
    var h = '<div class="pr"><div class="pr-cat">' + esc(r.category || "") + "</div><h1>" + esc(r.name) + "</h1>" +
      '<p class="pr-y">' + (sc.factor !== 1 ? "For " + E.fmtNum(sc.desired, 2) + " " + esc(E.yieldName(r.yield, sc.desired)) + " (book: " + E.fmtNum(r.yield.qty, 2) + " " + esc(E.yieldName(r.yield, r.yield.qty)) + ")" : "Makes " + E.fmtNum(r.yield.qty, 2) + " " + esc(E.yieldName(r.yield, r.yield.qty))) + "</p>" +
      sc.groups.map(function (g) { return "<h3>" + esc(g.title) + "</h3><ul>" + g.items.map(function (s) { var d = E.displayIngredient(s, mode, c); return "<li><b>" + esc(s.name) + "</b> — " + esc(s.kind === "unspecified" ? "(no quantity in book)" : d.text) + (s.note ? " <i>(" + esc(s.note) + ")</i>" : "") + "</li>"; }).join("") + "</ul>"; }).join("") +
      (r.stepGroups || []).map(function (g) { return "<h3>" + esc(g.title) + "</h3><ol>" + g.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>"; }).join("") +
      (r.note ? "<p><b>Note:</b> " + esc(r.note) + "</p>" : "") + (r.missing ? "<p><b>Not in the book:</b> " + esc(r.missing) + "</p>" : "") +
      '<p class="pr-foot">Bhoga Recipes · Kamala Lochana Dasa</p></div>';
    $("#printArea").innerHTML = h; document.body.classList.add("print-one");
    printNow(r.name);
  };

  /* -------------------------------------------------------------- editor */
  var draft = null;
  function groupsToText(groups) {
    return (groups || []).map(function (g, i) { return (groups.length > 1 || g.title !== "Ingredients" ? "# " + g.title + "\n" : "") + g.items.map(function (x) { return x.original; }).join("\n"); }).join("\n\n");
  }
  function stepsToText(sg) {
    return (sg || []).map(function (g) { return (sg.length > 1 || g.title !== "Method" ? "# " + g.title + "\n" : "") + g.steps.join("\n"); }).join("\n\n");
  }
  function textToGroups(text, old) {
    var groups = [], cur = null, prevItems = {};
    (old || []).forEach(function (g) { g.items.forEach(function (i) { prevItems[i.original] = i; }); });
    String(text).split(/\r?\n/).forEach(function (line) {
      var l = line.trim();
      if (!l) return;
      if (l[0] === "#") { cur = { title: l.replace(/^#+\s*/, "") || "Ingredients", items: [] }; groups.push(cur); return; }
      if (!cur) { cur = { title: "Ingredients", items: [] }; groups.push(cur); }
      if (prevItems[l]) { cur.items.push(prevItems[l]); return; } // keep confirmed settings for unchanged lines
      E.splitBookLine(l).forEach(function (p) { var it = E.parseIngredientLine(p.text, p.optional); it.original = E.splitBookLine(l).length > 1 ? p.text : l; cur.items.push(it); });
    });
    return groups.filter(function (g) { return g.items.length; });
  }
  function textToSteps(text) {
    var groups = [], cur = null;
    String(text).split(/\r?\n/).forEach(function (line) {
      var l = line.trim().replace(/^\d+[.)]\s*/, "");
      if (!l) return;
      if (l[0] === "#") { cur = { title: l.replace(/^#+\s*/, "") || "Method", steps: [] }; groups.push(cur); return; }
      if (!cur) { cur = { title: "Method", steps: [] }; groups.push(cur); }
      cur.steps.push(l);
    });
    return groups.filter(function (g) { return g.steps.length; });
  }

  App.routes.edit = function (id, params) {
    var isNew = id === "new";
    if (!draft || draft._for !== id) {
      var base = isNew ? { id: null, name: params.name || "", category: "", emoji: "🍽️", source: "user", yield: { qty: 4, unit: "servings", label: "", confirmed: true }, groups: [], stepGroups: [], note: "", missing: "", times: {}, warnings: [], offering: "", tags: [], image: null } : S.clone(recipeById(id));
      if (!base) return notFound();
      draft = base; draft._for = id; draft._ingText = groupsToText(base.groups); draft._stepText = stepsToText(base.stepGroups);
      draft._warnText = (base.warnings || []).map(function (w) { return (w.step != null ? "Step " + (w.step + 1) + ": " : "") + w.text; }).join("\n");
    }
    var d = draft, t = d.times || {};
    var cats = []; S.list().forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    return '<div class="screen editor"><h1 class="title">' + (isNew ? "New recipe" : "Edit " + esc(d.name)) + "</h1>" +
      (d.source === "book" ? '<div class="warn info">This is a book recipe. Your changes are saved separately — the book original is always kept and can be restored with “Reset to book version”.</div>' : "") +
      '<div class="form">' +
      field("Name", '<input data-in="ed" data-f="name" value="' + esc(d.name) + '" required>') +
      '<div class="two">' + field("Category", '<input list="cats" data-in="ed" data-f="category" value="' + esc(d.category) + '"><datalist id="cats">' + cats.map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("") + "</datalist>") +
        field("Emoji", '<input data-in="ed" data-f="emoji" value="' + esc(d.emoji || "") + '" maxlength="4">') + "</div>" +
      field("Photo", (d.image ? '<div class="thumb img" style="background-image:url(' + esc(d.image) + ')"></div><button class="btn small" data-act="rmImage">Remove photo</button> ' : "") + '<label class="btn small">Choose photo<input type="file" accept="image/*" data-in="image" hidden></label>') +
      '<fieldset><legend>Original yield (what this recipe makes)</legend><div class="three">' +
        field("Quantity", '<input type="number" step="any" min="0" data-in="ed" data-f="yield.qty" value="' + esc(d.yield.qty) + '">') +
        field("Unit", '<select data-in="ed" data-f="yield.unit">' + yieldOptions(d.yield.unit) + "</select>") +
        field("Label (optional)", '<input data-in="ed" data-f="yield.label" value="' + esc(d.yield.label || "") + '" placeholder="e.g. 50 g packets">') + "</div>" +
        '<label class="chk"><input type="checkbox" data-in="ed" data-f="yield.confirmed"' + (d.yield.confirmed ? " checked" : "") + "> I have checked this yield</label></fieldset>" +
      '<fieldset><legend>Ingredients</legend><p class="muted small">One per line, e.g. “Maida – 2 kg”, “Salt – 10–15 g”, “Hing – a pinch”, “Ghee – as needed”. Start a group with “# Syrup”. Quantities you leave out are never invented.</p>' +
        '<textarea rows="10" data-in="edText" data-f="_ingText">' + esc(d._ingText) + '</textarea><button class="btn small" data-act="parseIng">Check ingredients</button><div id="parsePreview">' + parsePreview() + "</div></fieldset>" +
      '<fieldset><legend>Method</legend><p class="muted small">One step per line. Start a group with “# Filling method”.</p><textarea rows="8" data-in="edText" data-f="_stepText">' + esc(d._stepText) + "</textarea></fieldset>" +
      '<fieldset><legend>Times &amp; temperature (not multiplied when scaling)</legend><div class="four">' +
        field("Prep (min)", '<input type="number" min="0" data-in="ed" data-f="times.prepMin" value="' + esc(t.prepMin || "") + '">') +
        field("Cook/bake (min)", '<input type="number" min="0" data-in="ed" data-f="times.cookMin" value="' + esc(t.cookMin || "") + '">') +
        field("Rest/proof (min)", '<input type="number" min="0" data-in="ed" data-f="times.restMin" value="' + esc(t.restMin || "") + '">') +
        field("Temperature", '<input data-in="ed" data-f="times.temp" value="' + esc(t.temp || "") + '" placeholder="e.g. 180°C oven">') + "</div></fieldset>" +
      '<fieldset><legend>Important warnings</legend><p class="muted small">One per line. Start with “Step 3:” to show it at that step in cooking mode.</p><textarea rows="3" data-in="edText" data-f="_warnText">' + esc(d._warnText) + "</textarea></fieldset>" +
      field("Note", '<textarea rows="2" data-in="ed" data-f="note">' + esc(d.note || "") + "</textarea>") +
      field("Missing information (shown as “Not in the book”)", '<textarea rows="2" data-in="ed" data-f="missing">' + esc(d.missing || "") + "</textarea>") +
      field("Bhoga offering notes for this recipe", '<textarea rows="2" data-in="ed" data-f="offering" placeholder="Recipe-specific devotional instructions">' + esc(d.offering || "") + "</textarea>") +
      field("Tags (comma separated: festival, Ekadashi, Janmashtami…)", '<input data-in="ed" data-f="tags" value="' + esc((d.tags || []).join(", ")) + '">') +
      '<div class="row sticky-actions"><button class="btn" data-act="cancelEdit">Cancel</button><button class="btn pri" data-act="saveEdit">Save recipe</button></div>' +
      "</div></div>";
    function field(label, inner) { return '<label class="field"><span>' + label + "</span>" + inner + "</label>"; }
  };
  var BEHAVIOURS = [["linear", "Linear"], ["range", "Range"], ["whole", "Whole pieces"], ["taste", "According to taste"], ["fixed", "Fixed (never scale)"], ["custom", "Custom %"], ["manual", "Manual adjustment"]];
  function parsePreview() {
    if (!draft) return "";
    var groups = draft._groups || draft.groups || [];
    if (!groups.length) return "";
    var i = 0;
    return '<div class="pp">' + groups.map(function (g, gi) {
      return "<h4>" + esc(g.title) + "</h4>" + g.items.map(function (it, ii) {
        i++;
        var amt = it.kind === "quantity" ? E.fmtAmount(it.min, it.max, it.unit) : it.kind === "taste" ? "to taste" : it.kind === "asreq" ? "as required" : it.kind === "info" ? it.note : "no quantity";
        return '<div class="pp-row' + (it.flags.length && !it.confirmed ? " flagged" : "") + '"><div><b>' + esc(it.name) + "</b> <span class=\"muted\">" + esc(amt) + "</span>" + (it.flags.length ? '<div class="flag">' + esc(it.flags.join(" ")) + "</div>" : "") + "</div>" +
          '<div class="pp-ctl"><select data-in="beh" data-g="' + gi + '" data-i="' + ii + '">' + BEHAVIOURS.map(function (b) { return '<option value="' + b[0] + '"' + (it.behaviour === b[0] ? " selected" : "") + ">" + b[1] + "</option>"; }).join("") + "</select>" +
          (it.behaviour === "custom" ? '<input type="number" class="pct" data-in="pct" data-g="' + gi + '" data-i="' + ii + '" value="' + esc(it.customPct == null ? 100 : it.customPct) + '" title="% of the linear change">%' : "") +
          '<label class="chk"><input type="checkbox" data-in="optI" data-g="' + gi + '" data-i="' + ii + '"' + (it.optional ? " checked" : "") + "> optional</label>" +
          (it.flags.length ? '<label class="chk"><input type="checkbox" data-in="confI" data-g="' + gi + '" data-i="' + ii + '"' + (it.confirmed ? " checked" : "") + "> checked</label>" : "") + "</div></div>";
      }).join("");
    }).join("") + "</div>";
  }
  function ensureGroups() { if (!draft._groups) draft._groups = textToGroups(draft._ingText, draft.groups); return draft._groups; }
  App.inputs.ed = function (el) {
    var f = el.dataset.f, v = el.type === "checkbox" ? el.checked : el.value;
    if (f === "tags") v = String(v).split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    if (/qty|Min$/.test(f) && v !== "") v = +v;
    var parts = f.split("."), o = draft;
    while (parts.length > 1) { var p = parts.shift(); o = o[p] || (o[p] = {}); }
    o[parts[0]] = v;
  };
  App.inputs.edText = function (el) { draft[el.dataset.f] = el.value; if (el.dataset.f === "_ingText") draft._groups = null; };
  App.actions.parseIng = function () { draft._groups = textToGroups(draft._ingText, draft.groups); $("#parsePreview").innerHTML = parsePreview(); };
  function itemAt(el) { return ensureGroups()[+el.dataset.g].items[+el.dataset.i]; }
  App.inputs.beh = function (el) { itemAt(el).behaviour = el.value; if (el.value === "custom" && itemAt(el).customPct == null) itemAt(el).customPct = 100; $("#parsePreview").innerHTML = parsePreview(); };
  App.inputs.pct = function (el) { itemAt(el).customPct = +el.value; };
  App.inputs.optI = function (el) { itemAt(el).optional = el.checked; };
  App.inputs.confI = function (el) { itemAt(el).confirmed = el.checked; el.closest(".pp-row").classList.toggle("flagged", !el.checked); };
  App.inputs.image = function (el) {
    var f = el.files && el.files[0]; if (!f) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var max = 900, w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
      var c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      draft.image = c.toDataURL("image/jpeg", 0.75); URL.revokeObjectURL(url); render();
    };
    img.onerror = function () { toast("Could not read this image"); };
    img.src = url;
  };
  App.actions.rmImage = function () { draft.image = null; render(); };
  App.actions.cancelEdit = function () { var id = draft && draft._for; draft = null; go(id && id !== "new" ? "#/r/" + id : "#/recipes"); };
  App.actions.saveEdit = function () {
    var d = draft;
    if (!String(d.name || "").trim()) { toast("Please enter a name"); return; }
    if (!(+d.yield.qty > 0)) { toast("Original yield must be more than 0"); return; }
    var r = S.clone(d);
    r.groups = ensureGroups();
    r.stepGroups = textToSteps(d._stepText);
    r.warnings = String(d._warnText || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var m = l.match(/^step\s*(\d+)\s*[:.-]\s*(.*)$/i);
      var old = (d.warnings || []).filter(function (w) { return w.text === (m ? m[2] : l); })[0];
      return { text: m ? m[2] : l, step: m ? +m[1] - 1 : null, source: old ? old.source : "user" };
    });
    r.yield.qty = +r.yield.qty;
    ["_for", "_ingText", "_stepText", "_warnText", "_groups"].forEach(function (k) { delete r[k]; });
    var dc = E.devotionalCheck(r, settings().devotional);
    if (dc.forbidden.length && !confirm("This recipe mentions " + dc.forbidden.join(", ") + ", which is not suitable for bhoga. Save anyway?")) return;
    if (dc.onionGarlic.length && !confirm("This recipe contains " + dc.onionGarlic.join(", ") + ". Your devotional standard excludes onion and garlic. Save anyway?")) return;
    if (!r.id) { r.id = S.newId(r.name); r.source = "user"; }
    var err = S.saveRecipe(r, d._for === "new" ? "Created" : "Edited");
    if (err) { toast(err, 5000); return; }
    delete App.ui.desired[r.id];
    draft = null; toast("Saved"); go("#/r/" + r.id);
  };

  /* -------------------------------------------------------- cooking mode */
  var tick = null;
  function session(id) {
    var c = db().cooking;
    if (!c || c.id !== id) {
      var r = recipeById(id);
      c = db().cooking = { id: id, desired: desiredFor(r), step: 0, checks: App.ui.checked[id] || {}, timers: [], startedAt: new Date().toISOString() };
      save();
    }
    App.ui.desired[id] = c.desired; App.ui.checked[id] = c.checks;
    return c;
  }
  function cookSteps(r) {
    var steps = E.allSteps(r);
    if (!steps.length) steps = [{ group: "Method", text: "The book has no written method for this recipe. Use the ingredient list" + (r.missing ? " — " + r.missing : ".") }];
    return steps;
  }
  App.routes.cook = function (id) {
    var r = recipeById(id); if (!r) return notFound();
    var c = session(id), steps = cookSteps(r), i = Math.min(c.step, steps.length - 1), st = steps[i];
    var sc = E.scaleRecipe(r, c.desired);
    var cues = E.extractCues(r);
    var stepTimes = cues.times.filter(function (x) { return x.step === i; });
    var nextTemp = cues.temps.filter(function (x) { return x.step != null && x.step > i && x.step <= i + 2; })[0];
    var hereTemp = cues.temps.filter(function (x) { return x.step === i; })[0];
    var warns = (r.warnings || []).filter(function (w) { return w.step === i || w.step == null; });
    if (i === 0 && r.note && !/important/i.test(r.note)) warns = warns.concat([{ text: r.note }]);
    var tips = [];
    if (nextTemp) tips.push("Coming up at step " + (nextTemp.step + 1) + ": " + nextTemp.text + " — start preheating/heating in time.");
    if (hereTemp) tips.push("Check the temperature: " + hereTemp.text + ".");
    if (i === 0 && (r.times || {}).temp) tips.push("Preheat: " + r.times.temp + ".");
    if (/\b(salt)\b/i.test(st.text) && /\byeast\b/i.test(st.text)) tips.push("General tip: keep concentrated salt from touching the yeast directly.");
    var timers = c.timers.map(timerHtml).join("");
    return '<div class="cook" id="cook">' +
      '<div class="ck-top"><button class="round" data-act="exitCook" aria-label="Close">✕</button><div class="ck-title"><b>' + esc(r.name) + "</b><small>" + E.fmtNum(c.desired, 2) + " " + esc(E.yieldName(r.yield, c.desired)) + " · step " + (i + 1) + " of " + steps.length + "</small></div>" +
        '<label class="chk awake"><input type="checkbox" data-in="awake"' + (settings().keepAwake ? " checked" : "") + "> Screen on</label></div>" +
      '<div class="ck-prog"><i style="width:' + Math.round((i + 1) / steps.length * 100) + '%"></i></div>' +
      '<div class="ck-body"><div class="ck-group">' + esc(st.group) + "</div>" +
        '<div class="ck-step">' + esc(st.text) + "</div>" +
        warns.map(function (w) { return '<div class="warn important">⚠ ' + esc(w.text) + "</div>"; }).join("") +
        tips.map(function (t) { return '<div class="warn info">' + esc(t) + "</div>"; }).join("") +
        (stepTimes.length ? '<div class="row">' + stepTimes.map(function (x) { return '<button class="btn" data-act="addTimer" data-min="' + x.max + '" data-label="' + esc((x.kind === "rest" ? "Rest: " : "") + "Step " + (i + 1) + " – " + x.text) + '">⏱ Start ' + esc(x.text) + " timer</button>"; }).join("") + "</div>" : "") +
        '<div class="timers" id="timers">' + timers + "</div>" +
        '<details class="ck-add"><summary>＋ Add timer (proofing, resting, preheat…)</summary><div class="row"><input id="tLabel" placeholder="Label" value="Timer"><input id="tMin" type="number" min="0.1" step="any" placeholder="min" value="10"><button class="btn pri" data-act="addTimerCustom">Start</button></div>' +
        '<div class="row">' + [["Proofing", 45], ["Resting", 30], ["Preheat oven", 15], ["Soaking", 20]].map(function (p) { return '<button class="btn small" data-act="addTimer" data-min="' + p[1] + '" data-label="' + p[0] + '">' + p[0] + " " + p[1] + "m</button>"; }).join("") + "</div></details>" +
        '<details class="ck-ings"' + (i === 0 ? " open" : "") + "><summary>Ingredients (scaled)</summary>" + ingredientRows(r, sc) + "</details>" +
      "</div>" +
      '<div class="ck-nav"><button class="btn big" data-act="stepNav" data-arg="-1"' + (i === 0 ? " disabled" : "") + ">‹ Previous</button>" +
        (i < steps.length - 1 ? '<button class="btn pri big" data-act="stepNav" data-arg="1">Next ›</button>' : '<button class="btn pri big" data-act="finishCook">✓ Finished</button>') + "</div></div>";
  };
  function timerHtml(t) {
    var left = t.paused ? t.remaining : Math.max(0, t.endAt - Date.now());
    return '<div class="timer' + (left <= 0 ? " ring" : "") + '" data-tid="' + t.id + '"><span class="tl">' + esc(t.label) + '</span><span class="tv">' + clock(left) + "</span>" +
      '<button class="btn small" data-act="toggleTimer" data-arg="' + t.id + '">' + (t.paused ? "Resume" : left <= 0 ? "Done" : "Pause") + "</button>" +
      '<button class="btn small" data-act="rmTimer" data-arg="' + t.id + '">✕</button></div>';
  }
  function clock(ms) { var s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); }
  function beep() {
    try {
      var A = window.AudioContext || window.webkitAudioContext, ac = App._ac || (App._ac = new A());
      [0, 0.35, 0.7].forEach(function (d) { var o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(0.25, ac.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d + 0.3); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.3); });
    } catch (e) {}
    var k = K(); if (k && k.vibrate) k.vibrate({ ms: 800 }).catch(function () {}); else if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
  }
  function startTick() {
    if (tick) return;
    tick = setInterval(function () {
      var c = db().cooking; if (!c) return;
      var box = $("#timers");
      c.timers.forEach(function (t) {
        if (t.paused) return;
        var left = t.endAt - Date.now();
        if (left <= 0 && !t.rang) { t.rang = true; save(); beep(); toast("⏱ " + t.label + " — time is up!", 6000); }
      });
      if (box) box.innerHTML = c.timers.map(timerHtml).join("");
    }, 1000);
  }
  function addTimer(label, min) {
    var c = db().cooking; if (!c || !(min > 0)) return;
    c.timers.push({ id: uid(), label: label, endAt: Date.now() + min * 60000, paused: false, rang: false });
    save(); $("#timers").innerHTML = c.timers.map(timerHtml).join(""); startTick();
    try { if (App._ac && App._ac.state === "suspended") App._ac.resume(); } catch (e) {}
  }
  App.actions.addTimer = function (el) { addTimer(el.dataset.label, +el.dataset.min); };
  App.actions.addTimerCustom = function () { addTimer($("#tLabel").value || "Timer", +$("#tMin").value); };
  App.actions.toggleTimer = function (el) {
    var c = db().cooking, t = c.timers.filter(function (x) { return x.id === el.dataset.arg; })[0]; if (!t) return;
    var left = t.endAt - Date.now();
    if (!t.paused && left <= 0) { c.timers = c.timers.filter(function (x) { return x !== t; }); }
    else if (t.paused) { t.paused = false; t.endAt = Date.now() + t.remaining; }
    else { t.paused = true; t.remaining = left; }
    save(); $("#timers").innerHTML = c.timers.map(timerHtml).join("");
  };
  App.actions.rmTimer = function (el) { var c = db().cooking; c.timers = c.timers.filter(function (x) { return x.id !== el.dataset.arg; }); save(); $("#timers").innerHTML = c.timers.map(timerHtml).join(""); };
  App.actions.stepNav = function (el) { var c = db().cooking; c.step = Math.max(0, c.step + +el.dataset.arg); save(); render(); window.scrollTo(0, 0); };
  App.actions.exitCook = function () { keepAwake(false); go("#/r/" + db().cooking.id); toast("Cooking saved — continue any time from Recipes"); };
  App.actions.finishCook = function () {
    var c = db().cooking; S.markCooked(c.id); keepAwake(false);
    var id = c.id; db().cooking = null; App.ui.checked[id] = {}; save();
    toast("Hare Krishna! Marked as cooked. Remember to offer the bhoga.", 4000); go("#/r/" + id);
  };
  App.inputs.awake = function (el) { settings().keepAwake = el.checked; save(); keepAwake(el.checked); };
  function keepAwake(on) {
    var k = K();
    if (k && k.keepAwake) k.keepAwake({ on: on }).catch(function () {});
    else if (navigator.wakeLock && on) navigator.wakeLock.request("screen").then(function (l) { App._wl = l; }).catch(function () {});
    else if (App._wl && !on) { App._wl.release(); App._wl = null; }
  }

  /* ------------------------------------------------------------- router */
  var TAB_OF = { recipes: "recipes", r: "recipes", edit: "recipes", cook: "recipes", calc: "calc", feast: "feast", ai: "ai", lists: "lists", settings: "", book: "" };
  function parseHash() {
    var h = location.hash || "#/recipes";
    if (h.indexOf("#/") !== 0) return null; // in-page anchors of the book view
    var q = h.split("?"), parts = q[0].slice(2).split("/"), params = {};
    (q[1] || "").split("&").forEach(function (kv) { if (!kv) return; var p = kv.split("="); params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); });
    return { name: parts[0] || "recipes", arg: parts[1] ? decodeURIComponent(parts[1]) : null, params: params };
  }
  function render() {
    var p = parseHash(); if (!p) return;
    if (p.name !== "edit") draft = draft && draft._for === p.arg ? draft : null;
    document.body.classList.remove("print-one");
    var isBook = p.name === "book";
    $("#bookView").hidden = !isBook; $("#view").hidden = isBook;
    document.body.classList.toggle("cooking", p.name === "cook");
    if (p.name !== "cook") keepAwake(false); else { keepAwake(settings().keepAwake); startTick(); }
    $$(".tabs a").forEach(function (a) { a.classList.toggle("on", a.dataset.tab === TAB_OF[p.name]); });
    if (isBook) return;
    var fn = App.routes[p.name] || App.routes.recipes, html;
    try { html = fn(p.arg, p.params); }
    catch (e) { console.error(e); html = '<div class="screen"><div class="warn bad">Something went wrong: ' + esc(e.message) + '</div><button class="btn" data-act="go" data-arg="#/recipes">Back</button></div>'; }
    $("#view").innerHTML = html;
    if (App.after[p.name]) App.after[p.name](p.arg, p.params);
  }
  App.after = {};
  App.render = render;

  function start() {
    S.load();
    applyTheme();
    document.addEventListener("click", function (ev) {
      var el = ev.target.closest("[data-act]");
      if (!el) return;
      var fn = App.actions[el.dataset.act];
      if (fn) { ev.preventDefault(); fn(el, ev); }
    });
    function onInput(ev) {
      var el = ev.target.closest("[data-in]");
      if (!el) return;
      var fn = App.inputs[el.dataset.in];
      if (!fn) return;
      // text fields update on input, the rest on change
      var live = el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/checkbox|radio|file/.test(el.type));
      if ((ev.type === "input") === live) fn(el, ev);
    }
    document.addEventListener("input", onInput);
    document.addEventListener("change", onInput);
    window.addEventListener("hashchange", function () { render(); if (parseHash()) window.scrollTo(0, 0); });
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    if (db().cooking && db().cooking.timers.length) startTick();
    render();
  }
  function applyTheme() {
    var t = settings().theme, dark = t === "dark" || (t === "auto" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = dark ? "#1d1410" : "#6b1e1e";
  }
  App.applyTheme = applyTheme;
  App.actions.theme = function () { var s = settings(); s.theme = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"; save(); applyTheme(); };
  App.actions.printBook = function () { printNow("Bhoga Recipes"); };
  App.start = start;
  return App;
})(window.BhogaEngine, window.BhogaStore);
