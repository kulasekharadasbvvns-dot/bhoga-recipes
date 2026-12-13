/*
 * Bhoga Smart Kitchen: on-device storage (localStorage).
 * - Book recipes always come from recipes.js; an edit is saved as a separate override,
 *   so "Reset to book version" can always bring the original back.
 * - Schema migrations copy the previous database to a backup key first and never delete data.
 * - The keys used by version 1.1 (bhoga-auto-update, bhoga-last-check, bhoga-update-history)
 *   are left untouched.
 */
var BhogaStore = (function (E) {
  "use strict";
  var KEY = "bhoga-kitchen-db", PREV = "bhoga-kitchen-db-prev", SCHEMA = 1;
  var db = null, bookCache = null, listeners = [];

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function now() { return new Date().toISOString(); }

  function defaults() {
    var dev = clone(E.DEFAULT_DEVOTIONAL);
    dev.offeringNote = "Cook with clean hands and a peaceful mind. Do not taste the preparation before it is offered. (Configurable — follow your temple's own standard.)";
    dev.templeName = "";
    return {
      schema: SCHEMA, createdAt: now(),
      recipes: {}, history: {}, favourites: [], notes: {}, recent: [],
      conversions: [], prices: {}, feasts: [], shopping: [], inventory: [],
      cooking: null, chat: [],
      settings: {
        theme: "auto", display: "written", cupMl: 240, currency: "INR",
        keepAwake: true, lang: "auto", devotional: dev,
        ai: { provider: "off", model: "", key: "", endpoint: "" }
      }
    };
  }

  // Fill in anything a newer version added, without removing what is there.
  function deepFill(target, def) {
    Object.keys(def).forEach(function (k) {
      if (target[k] === undefined) target[k] = clone(def[k]);
      else if (def[k] && typeof def[k] === "object" && !Array.isArray(def[k]) && target[k] && typeof target[k] === "object") deepFill(target[k], def[k]);
    });
    return target;
  }

  var MIGRATIONS = {
    // 1: first structured database. Future schema changes go here as 2:, 3: ...
  };

  function migrate(d) {
    var from = d.schema || 0;
    if (from < SCHEMA) {
      try { localStorage.setItem(PREV, JSON.stringify(d)); } catch (e) {}
      for (var v = from + 1; v <= SCHEMA; v++) if (MIGRATIONS[v]) MIGRATIONS[v](d);
      d.schema = SCHEMA;
    }
    return deepFill(d, defaults());
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    if (raw) {
      try { db = migrate(JSON.parse(raw)); }
      catch (e) {
        // never throw data away: keep the unreadable copy aside and start fresh
        try { localStorage.setItem(KEY + "-unreadable-" + Date.now(), raw); } catch (e2) {}
        db = defaults();
      }
    } else db = defaults();
    persist();
    return db;
  }

  var saveErr = null;
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); saveErr = null; }
    catch (e) { saveErr = "Storage is full. Remove some recipe photos or export a backup."; }
    listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
    return saveErr;
  }

  /* ------------------------------------------------------------ recipes */
  function book() {
    if (!bookCache) bookCache = (window.RECIPES || []).filter(function (r) { return r && r.name; }).map(E.fromBook);
    return bookCache;
  }
  function bookOriginal(id) { var b = book().filter(function (r) { return r.id === id; })[0]; return b ? clone(b) : null; }

  function list() {
    var out = book().map(function (b) { return db.recipes[b.id] || b; });
    Object.keys(db.recipes).forEach(function (id) {
      var r = db.recipes[id];
      if (r.source === "user") out.push(r);
    });
    return out;
  }
  function get(id) {
    if (db.recipes[id]) return db.recipes[id];
    return book().filter(function (r) { return r.id === id; })[0] || null;
  }
  function pushHistory(id, prev, why) {
    if (!prev) return;
    var h = db.history[id] || (db.history[id] = []);
    h.unshift({ at: now(), why: why || "Edited", recipe: clone(prev) });
    db.history[id] = h.slice(0, 15);
  }
  function saveRecipe(r, why) {
    var prev = get(r.id);
    if (prev) pushHistory(r.id, prev, why);
    r = clone(r);
    r.updatedAt = now();
    if (!r.createdAt) r.createdAt = r.updatedAt;
    if (r.source === "book") r.edited = true;
    db.recipes[r.id] = r;
    return persist();
  }
  function newId(name) {
    var base = String(name || "recipe").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recipe";
    var id = "u-" + base, n = 1;
    while (get(id)) { n++; id = "u-" + base + "-" + n; }
    return id;
  }
  function duplicate(id, name) {
    var src = get(id);
    if (!src) return null;
    var r = clone(src);
    r.id = newId(name || src.name + " copy");
    r.name = name || src.name + " (copy)";
    r.source = "user"; r.basedOn = src.id; delete r.edited; r.createdAt = null;
    saveRecipe(r, "Created");
    return r;
  }
  function deleteRecipe(id) {
    var r = get(id);
    if (!r) return;
    pushHistory(id, r, "Deleted");
    delete db.recipes[id];
    db.favourites = db.favourites.filter(function (x) { return x !== id; });
    persist();
  }
  function revertToBook(id) {
    if (!db.recipes[id] || db.recipes[id].source !== "book") return;
    pushHistory(id, db.recipes[id], "Before reset to book");
    delete db.recipes[id];
    persist();
  }
  function restoreVersion(id, idx) {
    var h = db.history[id] || [];
    if (!h[idx]) return;
    var r = clone(h[idx].recipe);
    if (r.source === "book" && !r.edited) { revertToBook(id); return; }
    saveRecipe(r, "Restored version from " + h[idx].at.slice(0, 16).replace("T", " "));
  }

  /* --------------------------------------------------------- favourites */
  function isFav(id) { return db.favourites.indexOf(id) >= 0; }
  function toggleFav(id) {
    if (isFav(id)) db.favourites = db.favourites.filter(function (x) { return x !== id; }); else db.favourites.unshift(id);
    persist();
  }
  function markCooked(id) {
    db.recent = [{ id: id, at: now() }].concat(db.recent.filter(function (x) { return x.id !== id; })).slice(0, 20);
    persist();
  }

  /* ------------------------------------------------------------ backup */
  function exportJSON() {
    var copy = clone(db);
    copy.settings.ai.key = ""; // never put the API key into a shared backup file
    return JSON.stringify({ app: "Bhoga Recipes", kind: "backup", exportedAt: now(), data: copy }, null, 1);
  }
  function importJSON(text, mode) {
    var obj = JSON.parse(text);
    var data = obj && obj.data ? obj.data : obj;
    if (!data || typeof data !== "object" || !data.settings || !data.recipes) throw new Error("This is not a Bhoga Recipes backup file.");
    try { localStorage.setItem(PREV, JSON.stringify(db)); } catch (e) {}
    if (mode === "replace") {
      var key = db.settings.ai.key;
      db = migrate(data);
      if (!db.settings.ai.key) db.settings.ai.key = key;
    } else {
      // merge: add what is missing, keep what is here
      Object.keys(data.recipes || {}).forEach(function (id) { if (!db.recipes[id]) db.recipes[id] = data.recipes[id]; });
      ["favourites"].forEach(function (k) { (data[k] || []).forEach(function (x) { if (db[k].indexOf(x) < 0) db[k].push(x); }); });
      Object.keys(data.notes || {}).forEach(function (id) { if (!db.notes[id]) db.notes[id] = data.notes[id]; });
      Object.keys(data.prices || {}).forEach(function (id) { if (!db.prices[id]) db.prices[id] = data.prices[id]; });
      ["conversions", "feasts", "shopping", "inventory"].forEach(function (k) {
        var have = {}; db[k].forEach(function (x) { have[x.id] = 1; });
        (data[k] || []).forEach(function (x) { if (!x.id || !have[x.id]) db[k].push(x); });
      });
    }
    return persist();
  }
  function exportRecipe(id) {
    var r = get(id);
    return JSON.stringify({ app: "Bhoga Recipes", kind: "recipe", exportedAt: now(), recipe: r }, null, 1);
  }
  function importRecipe(text) {
    var obj = JSON.parse(text);
    var r = obj && obj.recipe;
    if (!r || !r.name || !r.groups) throw new Error("This is not a Bhoga recipe file.");
    r = clone(r);
    r.id = newId(r.name); r.source = "user"; delete r.edited;
    saveRecipe(r, "Imported");
    return r;
  }

  function onChange(fn) { listeners.push(fn); }

  return {
    load: load, persist: persist, get db() { return db; }, lastError: function () { return saveErr; },
    list: list, get: get, book: book, bookOriginal: bookOriginal, saveRecipe: saveRecipe, newId: newId,
    duplicate: duplicate, deleteRecipe: deleteRecipe, revertToBook: revertToBook, restoreVersion: restoreVersion,
    isFav: isFav, toggleFav: toggleFav, markCooked: markCooked,
    exportJSON: exportJSON, importJSON: importJSON, exportRecipe: exportRecipe, importRecipe: importRecipe,
    onChange: onChange, clone: clone
  };
})(window.BhogaEngine);
