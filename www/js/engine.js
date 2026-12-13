/*
 * Bhoga Smart Kitchen: deterministic calculation engine.
 * Pure functions only (no DOM, no storage) so the app, the AI assistant and the tests
 * all use the same maths. Nothing here ever changes a saved recipe.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BhogaEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ units */
  // dim: mass (base g), vol (base ml), count (base piece). Others are their own dimension.
  var UNITS = {
    mg: { dim: "mass", f: 0.001, label: "mg" },
    g: { dim: "mass", f: 1, label: "g" },
    kg: { dim: "mass", f: 1000, label: "kg" },
    ml: { dim: "vol", f: 1, label: "ml" },
    l: { dim: "vol", f: 1000, label: "L" },
    cup: { dim: "vol", f: "cup", label: "cup", plural: "cups" },
    tbsp: { dim: "vol", f: 15, label: "tbsp" },
    tsp: { dim: "vol", f: 5, label: "tsp" },
    pcs: { dim: "count", f: 1, label: "pcs" },
    dozen: { dim: "count", f: 12, label: "dozen" },
    pinch: { dim: "pinch", f: 1, label: "pinch", plural: "pinches" },
    drop: { dim: "drop", f: 1, label: "drop", plural: "drops" }
  };
  var ALIASES = {
    mg: "mg", milligram: "mg", milligrams: "mg",
    g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gr: "g", "ग्राम": "g",
    kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg", "किलो": "kg",
    ml: "ml", millilitre: "ml", milliliter: "ml", millilitres: "ml", milliliters: "ml",
    l: "l", lt: "l", ltr: "l", ltrs: "l", litre: "l", liter: "l", litres: "l", liters: "l", "लीटर": "l", "लिटर": "l",
    cup: "cup", cups: "cup", "कप": "cup",
    tbsp: "tbsp", tbs: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
    tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp",
    pcs: "pcs", pc: "pcs", piece: "pcs", pieces: "pcs", nos: "pcs", no: "pcs", "पीस": "pcs",
    dozen: "dozen",
    pinch: "pinch", pinches: "pinch", "चुटकी": "pinch",
    drop: "drop", drops: "drop"
  };
  // Kitchen words the book uses as units. They are kept as their own custom units.
  var CUSTOM_UNITS = ["packet", "packets", "bowl", "bowls", "handful", "handfuls", "mutha", "bunch", "bunches", "stick", "sticks", "glass", "glasses", "katori", "box", "tin", "pack"];

  function unitKey(u) {
    if (!u) return null;
    var k = String(u).toLowerCase().replace(/\.$/, "");
    if (ALIASES[k]) return ALIASES[k];
    if (CUSTOM_UNITS.indexOf(k) >= 0) return "x:" + k.replace(/(es|s)$/, "").replace(/bunche$/, "bunch");
    return null;
  }
  function unitInfo(key, ctx) {
    if (!key) return null;
    if (UNITS[key]) {
      var u = UNITS[key];
      return { dim: u.dim, f: u.f === "cup" ? cupMl(ctx) : u.f, label: u.label, plural: u.plural };
    }
    if (key.indexOf("x:") === 0) return { dim: key, f: 1, label: key.slice(2), plural: key.slice(2) + "s", custom: true };
    return null;
  }
  function unitLabel(key, n) {
    var info = unitInfo(key);
    if (!info) return "";
    if (n != null && Math.abs(n - 1) > 1e-9 && info.plural) {
      if (key === "pinch" || key === "drop" || key === "cup" || info.custom) return info.plural;
    }
    return info.label;
  }
  function cupMl(ctx) { return (ctx && ctx.cupMl) || 240; }

  /* ------------------------------------------------------------ numbers */
  var VULGAR = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875, "⅕": 0.2, "⅙": 1 / 6 };
  var DEVA_DIGITS = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
  function normDigits(s) { return String(s).replace(/[०-९]/g, function (c) { return DEVA_DIGITS[c]; }); }

  // One number: "2", "2.5", "2½", "½", "1/2", "1 1/2"
  var NUM = "(?:\\d+(?:[.,]\\d+)?\\s*[½⅓⅔¼¾⅛⅜⅝⅞⅕⅙]|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞⅕⅙])";
  function parseNumber(s) {
    if (s == null) return null;
    s = normDigits(String(s)).trim();
    var m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[2] == 0 ? null : m[1] / m[2];
    if ((m = s.match(/^(\d+(?:[.,]\d+)?)?\s*([½⅓⅔¼¾⅛⅜⅝⅞⅕⅙])$/))) return (m[1] ? parseFloat(m[1].replace(",", ".")) : 0) + VULGAR[m[2]];
    if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
    return null;
  }
  // "10–15", "10-15", "2 to 3", or a single number. Returns {min,max} or null.
  var RANGE_RE = new RegExp("^(" + NUM + ")(?:\\s*(?:–|-|to)\\s*(" + NUM + "))?");
  function parseRange(s) {
    s = normDigits(String(s)).trim();
    var m = s.match(RANGE_RE);
    if (!m) return null;
    var a = parseNumber(m[1]), b = m[2] ? parseNumber(m[2]) : a;
    if (a == null || b == null) return null;
    return { min: Math.min(a, b), max: Math.max(a, b), rest: s.slice(m[0].length) };
  }

  /* --------------------------------------------------- ingredient knowledge */
  // Canonical names so "maida", "Maida (all-purpose flour)" and "मैदा" are the same item.
  var SYNONYMS = [
    ["maida", ["maida", "all purpose flour", "all-purpose flour", "refined flour", "plain flour", "मैदा"]],
    ["atta", ["atta", "wheat flour", "whole wheat flour", "आटा", "पिठो"]],
    ["besan", ["besan", "gram flour", "chickpea flour", "बेसन"]],
    ["suji", ["suji", "sooji", "semolina", "rava", "rawa", "सूजी", "सुजी"]],
    ["corn flour", ["corn flour", "cornflour", "corn starch", "cornstarch", "मक्की का आटा"]],
    ["sugar", ["sugar", "chini", "cheeni", "चीनी", "चिनी"]],
    ["salt", ["salt", "namak", "नमक", "नुन"]],
    ["black salt", ["black salt", "kala namak", "काला नमक"]],
    ["rock salt", ["rock salt", "sendha namak", "सेंधा नमक"]],
    ["ghee", ["ghee", "घी", "ghiu", "घिउ"]],
    ["oil", ["oil", "tel", "तेल", "refined oil", "mustard oil"]],
    ["butter", ["butter", "makhan", "मक्खन"]],
    ["milk", ["milk", "doodh", "dudh", "दूध", "दुध"]],
    ["curd", ["curd", "dahi", "yogurt", "yoghurt", "दही"]],
    ["paneer", ["paneer", "cottage cheese", "पनीर"]],
    ["water", ["water", "pani", "paani", "पानी", "पानि"]],
    ["rice", ["rice", "chawal", "चावल", "chamal", "चामल", "भात"]],
    ["arhar daal", ["arhar daal", "arhar dal", "toor dal", "tuvar dal", "अरहर दाल"]],
    ["potato", ["potato", "potatoes", "aalu", "aloo", "alu", "आलू", "आलु"]],
    ["tomato", ["tomato", "tomatoes", "tamatar", "टमाटर", "गोलभेडा"]],
    ["green chilli", ["green chilli", "green chilly", "green chillies", "hari mirch", "dalle khursani", "हरी मिर्च", "खुर्सानी"]],
    ["ginger", ["ginger", "adrak", "अदरक", "अदुवा"]],
    ["turmeric", ["turmeric", "haldi", "हल्दी", "बेसार"]],
    ["cumin", ["cumin", "cumin seeds", "jeera", "jira", "जीरा"]],
    ["coriander leaves", ["coriander leaves", "green coriander", "green dhaniya", "dhaniya leaves", "धनिया पत्ती"]],
    ["coriander seeds", ["coriander seeds", "dhaniya seeds", "धनिया"]],
    ["ajwain", ["ajwain", "carom seeds", "अजवाइन"]],
    ["hing", ["hing", "asafoetida", "हींग"]],
    ["peanuts", ["peanuts", "peanut", "moongfali", "momfali", "mungfali", "मूंगफली"]],
    ["green peas", ["green matar", "frozen matar", "frozen peas", "peas", "matar", "मटर"]],
    ["cardamom", ["cardamom", "elaichi", "इलायची", "अलैंची"]],
    ["black pepper", ["black pepper", "kali mirch", "काली मिर्च"]],
    ["baking powder", ["baking powder"]],
    ["baking soda", ["baking soda", "soda", "meetha soda"]],
    ["yeast", ["yeast", "dry yeast", "instant yeast", "खमीर"]],
    ["citric acid", ["citric acid", "nimbu sat"]],
    ["jaggery", ["jaggery", "gur", "गुड़"]],
    ["red chilli powder", ["red chilli powder", "chilli powder", "lal mirch", "लाल मिर्च"]],
    ["capsicum", ["capsicum", "shimla mirch", "shimla", "शिमला मिर्च"]],
    ["cauliflower", ["cauliflower", "gobhi", "गोभी", "काउली"]]
  ];
  var SYN_INDEX = (function () {
    var idx = [];
    SYNONYMS.forEach(function (e) { e[1].forEach(function (w) { idx.push([w.toLowerCase(), e[0]]); }); });
    idx.sort(function (a, b) { return b[0].length - a[0].length; }); // longest match first
    return idx;
  })();
  var DIFFERENT_PRODUCT = /\b(masala|sauce|paste|powder|chips|ketchup|puree|juice|stems?|essence|colour|color|leaves|seeds|stick|oil|flour)\b/;
  function cleanName(name) {
    return String(name || "").toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .replace(/^optional:\s*/, "")
      .replace(/\b(boiled|fresh|fine|finely|chopped|roughly|cut|frozen|dry|dried|roasted|whole)\b/g, function (w) { return w === "frozen" ? w : " "; })
      .replace(/[^a-zऀ-ॿ ]+/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  // Returns a canonical key for matching/aggregating. Unknown names fall back to their cleaned form.
  function canonical(name) {
    var c = cleanName(name);
    if (!c) return "";
    for (var i = 0; i < SYN_INDEX.length; i++) {
      var w = SYN_INDEX[i][0];
      if (c === w) return SYN_INDEX[i][1];
    }
    for (i = 0; i < SYN_INDEX.length; i++) {
      w = SYN_INDEX[i][0];
      var re = new RegExp("(^| )" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "( |$)");
      if (re.test(c)) {
        // "paneer masala", "tomato sauce", "lemon juice" are different products
        var rest = (" " + c + " ").replace(" " + w + " ", " ");
        if (DIFFERENT_PRODUCT.test(rest) && !DIFFERENT_PRODUCT.test(w)) return c;
        return SYN_INDEX[i][1];
      }
    }
    return c;
  }

  // Approximate reference densities (grams per millilitre). Used only when the user has not
  // saved their own measurement and the recipe itself gives no weight/volume pair. Always shown
  // to the user as "approximate".
  var REF_DENSITY = {
    water: 1.0, milk: 1.03, curd: 1.03, oil: 0.92, ghee: 0.91, butter: 0.95,
    maida: 0.53, atta: 0.5, besan: 0.38, suji: 0.7, "corn flour": 0.54,
    sugar: 0.85, "powdered sugar": 0.5, salt: 1.2, "black salt": 1.1, "rock salt": 1.1,
    rice: 0.78, "baking powder": 0.92, "baking soda": 1.0, yeast: 0.63, jaggery: 0.8,
    "citric acid": 1.0, turmeric: 0.6, "red chilli powder": 0.5, honey: 1.42, "milk powder": 0.5
  };

  var SENSITIVE = ["salt", "black salt", "rock salt", "yeast", "baking powder", "baking soda", "citric acid", "turmeric", "red chilli powder", "hing", "ajwain", "cumin", "black pepper", "cardamom", "coriander seeds"];
  var SENSITIVE_WORDS = /\b(salt|namak|yeast|baking|soda|essence|citric|masala|chilli|chilly|haldi|turmeric|hing|ajwain|jeera|cumin|pepper|clove|cloves|cardamom|cinnamon|methi|colour|color|garam|phoron|foran|amchur|spice)\b/i;

  var CATEGORY_RULES = [
    ["Flour & grains", /\b(maida|atta|besan|suji|flour|rice|semolina|corn flour|poha|dal|daal)\b/],
    ["Dairy", /\b(milk|ghee|butter|curd|paneer|cheese|cream|khoya|dahi)\b/],
    ["Sweeteners", /\b(sugar|jaggery|honey|gur)\b/],
    ["Spices & salt", SENSITIVE_WORDS],
    ["Leavening", /\b(yeast|baking powder|baking soda)\b/],
    ["Vegetables", /\b(potato|aalu|aloo|tomato|carrot|beans|cabbage|capsicum|shimla|cauliflower|matar|peas|chilli|ginger|semi|mula|paalak|saag|chamsur|coriander|dhaniya|corn|tomatoes|vegetable)\b/],
    ["Oil & fat", /\b(oil)\b/],
    ["Nuts & dry fruit", /\b(cashew|raisin|munakka|peanut|momfali|moongfali|almond|nuts)\b/],
    ["Water", /\bwater\b/]
  ];
  function categoryOf(name) {
    var c = String(name || "").toLowerCase();
    if (/\bwater\b/.test(c)) return "Water";
    if (/\b(yeast|baking powder|baking soda)\b/.test(c)) return "Leavening";
    for (var i = 0; i < CATEGORY_RULES.length; i++) if (CATEGORY_RULES[i][1].test(c)) return CATEGORY_RULES[i][0];
    return "Other";
  }

  /* --------------------------------------------------- ingredient parsing */
  var uid = 0;
  function newId() { uid += 1; return "i" + Date.now().toString(36) + uid.toString(36); }

  // Parses "<qty><unit> <rest>" e.g. "700–800 ml", "2½ tsp", "4 mutha". Unit is optional.
  var QTY_UNIT_RE = new RegExp("^(" + NUM + ")(?:\\s*(?:–|-|to)\\s*(" + NUM + "))?\\s*([a-zA-Z\\u0900-\\u097f]+\\.?)?");
  function parseQtyUnit(text) {
    var s = normDigits(String(text)).trim();
    var m = s.match(QTY_UNIT_RE);
    if (!m) return null;
    var a = parseNumber(m[1]), b = m[2] ? parseNumber(m[2]) : a;
    if (a == null || b == null) return null;
    var unit = null, rest = s.slice(m[0].length);
    if (m[3]) {
      unit = unitKey(m[3]);
      if (!unit) rest = s.slice(s.indexOf(m[3], m[1].length)); // the word is not a unit; keep it in the text
    }
    return { min: Math.min(a, b), max: Math.max(a, b), unit: unit, rest: rest.trim() };
  }

  function splitBookLine(line) {
    // "Optional: boiled chana – 200 g; panch phoron (5 foran) – 5 g" -> two optional items
    var s = String(line).trim();
    var opt = /^optional\s*:\s*/i.test(s);
    if (opt) {
      s = s.replace(/^optional\s*:\s*/i, "");
      var parts = s.split(/\s*;\s*/);
      if (parts.length > 1 || / – | - /.test(s)) return parts.map(function (p) { return { text: p, optional: true }; });
      // "Optional: cashew nuts, raisins (munakka), coriander leaves"
      return s.split(/\s*,\s*(?![^()]*\))/).map(function (p) { return { text: p, optional: true }; });
    }
    return [{ text: s, optional: false }];
  }

  function parseIngredientLine(line, optionalHint) {
    var original = String(line).trim();
    var ing = {
      id: newId(), original: original, name: original, min: null, max: null, unit: null,
      kind: "unspecified", optional: !!optionalHint, note: "", alt: [], flags: [],
      behaviour: "linear", precision: null, category: "Other", confirmed: false
    };
    var dash = original.search(/\s[–—-]\s/);
    var name = dash >= 0 ? original.slice(0, dash).trim() : original;
    var right = dash >= 0 ? original.slice(dash + 3).trim() : "";

    // "Tomatoes (about 7)" -> quantity inside the name
    if (dash < 0) {
      var about = name.match(/^(.*?)\s*\((?:about|approx\.?|around|~)\s*([^)]*)\)\s*$/i);
      if (about) { name = about[1]; right = about[2]; ing.flags.push("Approximate quantity in the book (\"about\")."); }
    }
    ing.name = name;
    ing.category = categoryOf(name);

    if (/^time$/i.test(name)) { // "Time – 7–8 minutes" is information, not an ingredient
      ing.kind = "info"; ing.behaviour = "fixed"; ing.note = right; return ing;
    }
    if (!right) {
      ing.kind = "unspecified"; ing.behaviour = "manual";
      ing.flags.push("No quantity in the book.");
      return ing;
    }
    if (/\boptional\b/i.test(right) && !/\d/.test(right)) {
      ing.optional = true; ing.kind = "asreq"; ing.behaviour = "taste"; ing.note = right.replace(/\boptional\b/i, "").replace(/^[\s,–-]+|[\s,–-]+$/g, "");
      return ing;
    }

    // pull out parentheses: unit alternatives like "(2½ tsp)" / "(15 g)" or notes like "(add slowly)"
    var notes = [];
    var main = right.replace(/\(([^()]*)\)/g, function (_, inner) {
      var q = parseQtyUnit(inner);
      if (q && q.unit && !q.rest) ing.alt.push({ min: q.min, max: q.max, unit: q.unit });
      else notes.push(inner.trim());
      return " ";
    }).replace(/\s+/g, " ").trim();

    var low = main.toLowerCase();
    if (/^to taste|according to taste|as per taste|^as per your taste/.test(low)) {
      ing.kind = "taste"; ing.behaviour = "taste";
    } else if (/^(as needed|as required|as much as required|as much as needed|for frying|for dipping|for deep frying|to make|for greasing|as per need)/.test(low)) {
      ing.kind = "asreq"; ing.behaviour = "taste"; if (!/^as /.test(low)) notes.unshift(main);
    } else if (/^(some|a few|few|little|a little)$/.test(low)) {
      ing.kind = "unspecified"; ing.behaviour = "manual"; ing.flags.push("Book says \"" + main + "\" — no exact quantity.");
    } else if (/^a pinch/.test(low)) {
      ing.kind = "quantity"; ing.min = ing.max = 1; ing.unit = "pinch";
    } else if (/^a handful/.test(low)) {
      ing.kind = "quantity"; ing.min = ing.max = 1; ing.unit = "x:handful"; ing.flags.push("\"A handful\" is approximate.");
    } else {
      var q = parseQtyUnit(main);
      if (q) {
        ing.kind = "quantity"; ing.min = q.min; ing.max = q.max; ing.unit = q.unit;
        var rest = q.rest;
        // "1 bowl/cup" is ambiguous
        var slash = rest.match(/^\/\s*([a-z]+)/i);
        if (slash) { ing.flags.push("Unit is ambiguous in the book (" + (q.unit ? unitLabel(q.unit) : "") + "/" + slash[1] + ")."); rest = rest.slice(slash[0].length); }
        if (rest) {
          if (/^(as needed|as required)/i.test(rest)) ing.note = rest; else notes.unshift(rest.replace(/^[,;]\s*/, ""));
        }
        if (!q.unit) {
          if (/^(pieces?|pcs)$/i.test(rest)) ing.unit = "pcs";
          else { ing.unit = "pcs"; if (!/tomato|potato|lemon|chilli|clove|cardamom|leaf|leaves|banana/i.test(name)) ing.flags.push("No unit in the book; counted as pieces."); }
        }
      } else {
        ing.kind = "unspecified"; ing.behaviour = "manual";
        notes.unshift(main);
        ing.flags.push("No quantity in the book.");
      }
    }
    if (ing.alt.length && ing.kind === "quantity") {
      // keep the book's own weight/volume pair as ingredient-specific conversion information
      ing.conv = recipeDensity(ing);
    }
    var noteText = notes.filter(Boolean).join("; ");
    ing.note = [ing.note, noteText].filter(Boolean).join("; ");
    if (/ratio/i.test(ing.note)) ing.flags.push("Linked to another ingredient by ratio — check both quantities.");

    // default scaling behaviour
    if (ing.kind === "quantity") {
      if (ing.min !== ing.max) ing.behaviour = "range";
      var ui = unitInfo(ing.unit);
      if (ui && (ui.dim === "count" || ui.custom) && ing.unit !== "x:handful" && ing.unit !== "x:mutha" && ing.unit !== "x:bowl") ing.behaviour = ing.min !== ing.max ? "range" : "whole";
      if (ing.min !== ing.max && ui && (ui.dim === "count")) ing.wholeRange = true;
    }
    ing.sensitive = isSensitive(name);
    return ing;
  }

  function recipeDensity(ing) {
    var main = unitInfo(ing.unit), out = null;
    ing.alt.forEach(function (a) {
      var ai = unitInfo(a.unit);
      if (!main || !ai) return;
      if (main.dim === "mass" && ai.dim === "vol") out = (ing.min * main.f) / (a.min * ai.f);
      if (main.dim === "vol" && ai.dim === "mass") out = (a.min * ai.f) / (ing.min * main.f);
    });
    return out ? { gPerMl: out, source: "recipe" } : null;
  }

  function isSensitive(name) {
    var c = canonical(name);
    var bare = String(name).replace(/\(.*?\)/g, " ");
    if (/^\s*(oil|ghee|water|butter)\b/i.test(bare)) return false;
    return SENSITIVE.indexOf(c) >= 0 || SENSITIVE_WORDS.test(bare);
  }

  function parseIngredientLines(lines) {
    var out = [];
    (lines || []).forEach(function (l) {
      splitBookLine(l).forEach(function (p) { out.push(parseIngredientLine(p.text, p.optional)); });
    });
    return out;
  }

  /* ------------------------------------------------ book -> structured recipe */
  var YIELD_UNITS = {
    devotees: "devotees", servings: "servings", pieces: "pieces", breads: "breads", cupcakes: "cupcakes",
    bowls: "bowls", plates: "plates", batches: "batches", packets: "packets", kg: "kg", litres: "litres", custom: "custom"
  };
  var COUNTABLE_YIELDS = ["devotees", "servings", "pieces", "breads", "cupcakes", "bowls", "plates", "packets"];

  var BOOK_YIELDS = {
    // Only yields the book itself states. Every other recipe starts as "1 batch as written".
    "feast-25": { qty: 25, unit: "devotees", label: "", confirmed: true, from: "Book title: Food for 25 Devotees" },
    "butter-bread": { qty: 4, unit: "breads", label: "", confirmed: true, from: "Your recipe (update 2.0.1): yield 4 breads" },
    "carob-cupcakes": { qty: 25, unit: "cupcakes", label: "23–25 per batch", confirmed: true, from: "Your recipe (update 2.0.1): 23–25 cupcakes; 25 = oven capacity" },
    "potato-chips": { qty: 10, unit: "packets", label: "50 g packets", confirmed: true, from: "Book: 2 kg potato gives 10 packets of 50 g" }
  };

  function fromBook(r) {
    var groups = [];
    if (r.isFeast && r.sections) {
      r.sections.forEach(function (s) { groups.push({ title: s.title, items: parseIngredientLines(s.items) }); });
    } else if (r.ingredients && r.ingredients.length) {
      groups.push({ title: r.filling ? "Dough" : "Ingredients", items: parseIngredientLines(r.ingredients) });
    }
    if (r.syrup) groups.push({ title: "Syrup (cashni)", items: parseIngredientLines(r.syrup) });
    if (r.filling) groups.push({ title: r.filling.title, items: parseIngredientLines(r.filling.ingredients) });
    if (r.masala) groups.push({ title: "Masala", items: parseIngredientLines(r.masala) });

    var stepGroups = [];
    if (r.filling && r.filling.steps && r.filling.steps.length) stepGroups.push({ title: "Filling method", steps: r.filling.steps.slice() });
    if (r.steps && r.steps.length) stepGroups.push({ title: "Method", steps: r.steps.slice() });

    var y = BOOK_YIELDS[r.id] || { qty: 1, unit: "batches", label: "", confirmed: false, from: "The book does not state the yield. 1 batch = the recipe exactly as written." };
    var warnings = [];
    if (r.note && /important/i.test(r.note)) warnings.push({ text: r.note, step: null, source: "book" });

    return {
      id: r.id, name: r.name, category: r.category || "", emoji: r.emoji || "🍽️",
      source: "book", addedIn: r.addedIn || null, isFeast: !!r.isFeast,
      yield: { qty: y.qty, unit: y.unit, label: y.label, confirmed: y.confirmed, from: y.from },
      groups: groups, stepGroups: stepGroups,
      table: r.table || null, note: r.note || "", missing: r.missing || "",
      times: { prepMin: null, cookMin: null, restMin: null, temp: "" },
      warnings: warnings, offering: "", tags: [], image: null,
      bookText: { ingredients: r.ingredients || [], syrup: r.syrup || null, masala: r.masala || null, filling: r.filling || null, sections: r.sections || null }
    };
  }

  function allIngredients(recipe) {
    var out = [];
    (recipe.groups || []).forEach(function (g) { (g.items || []).forEach(function (i) { out.push(i); }); });
    return out;
  }
  function allSteps(recipe) {
    var out = [];
    (recipe.stepGroups || []).forEach(function (g) { (g.steps || []).forEach(function (s) { out.push({ group: g.title, text: s }); }); });
    return out;
  }

  /* ---------------------------------------------------------------- scaling */
  function scaleFactor(originalQty, desiredQty) {
    var o = +originalQty, d = +desiredQty;
    if (!(o > 0) || !(d >= 0) || !isFinite(o) || !isFinite(d)) return null;
    return d / o;
  }

  // Returns a NEW object; never touches `ing`.
  function scaleIngredient(ing, f) {
    var s = { ref: ing, name: ing.name, unit: ing.unit, kind: ing.kind, optional: ing.optional, note: ing.note, behaviour: ing.behaviour, flags: ing.flags.slice(), sensitive: ing.sensitive, warn: [] };
    if (ing.kind !== "quantity" || f == null) { s.min = ing.min; s.max = ing.max; s.scaled = false; return s; }
    var b = ing.behaviour, min = ing.min, max = ing.max;
    if (b === "fixed") { s.min = min; s.max = max; s.scaled = false; s.warn.push("Fixed quantity (not scaled)."); return s; }
    if (b === "taste") { s.min = min; s.max = max; s.scaled = false; s.warn.push("Book amount shown; adjust to taste."); return s; }
    var mult = f;
    if (b === "custom" && ing.customPct != null) mult = 1 + (f - 1) * (ing.customPct / 100);
    s.min = min * mult; s.max = max * mult; s.scaled = true;
    if (b === "whole" || ing.wholeRange) {
      var rmin = Math.max(1, Math.round(s.min)), rmax = Math.max(1, Math.round(s.max));
      if (Math.abs(rmin - s.min) > 0.05 || Math.abs(rmax - s.max) > 0.05) s.warn.push("Rounded to whole " + (unitLabel(ing.unit, 2) || "pieces") + " (exact: " + fmtNum(s.min, 2) + (s.max !== s.min ? "–" + fmtNum(s.max, 2) : "") + ").");
      s.min = rmin; s.max = rmax;
    }
    if (b === "manual") s.warn.push("Manual adjustment required — check this amount yourself.");
    if (b === "custom" && ing.customPct != null) s.warn.push("Custom rule: " + ing.customPct + "% of the linear change.");
    if (ing.sensitive && (f >= 3 || f <= 1 / 3)) s.warn.push("Scaled in the book's proportion. For a big change, taste and review this amount.");
    return s;
  }

  function scaleRecipe(recipe, desiredQty, opts) {
    var f = scaleFactor(recipe.yield && recipe.yield.qty, desiredQty);
    var groups = (recipe.groups || []).map(function (g) {
      return { title: g.title, items: g.items.map(function (i) { return scaleIngredient(i, f); }) };
    });
    var warnings = [];
    if (f != null && (f >= 3 || f <= 1 / 3)) {
      var sens = allIngredients(recipe).filter(function (i) { return i.sensitive && i.kind === "quantity"; }).map(function (i) { return i.name; });
      if (sens.length) warnings.push({ level: "review", text: "Big scale change (×" + fmtNum(f, 2) + "). Salt, spices and leavening (" + sens.slice(0, 6).join(", ") + (sens.length > 6 ? "…" : "") + ") are kept in the book's proportion — taste and review." });
    }
    if (f != null && f > 4) warnings.push({ level: "capacity", text: "Large quantity: check that your vessels, kadhai or oven can hold it. Cook in batches if needed (see Calculator → Batches)." });
    var unspecified = allIngredients(recipe).filter(function (i) { return i.kind === "unspecified"; }).length;
    if (unspecified) warnings.push({ level: "info", text: unspecified + " ingredient" + (unspecified > 1 ? "s have" : " has") + " no quantity in the book, so " + (unspecified > 1 ? "they are" : "it is") + " not scaled." });
    if (f != null && f !== 1) warnings.push({ level: "info", text: "Cooking temperature, frying/baking time, resting and preheating times are not multiplied. Bigger batches may need cooking in rounds." });
    if (recipe.yield && !recipe.yield.confirmed) warnings.push({ level: "info", text: "Yield not given in the book: 1 batch = the recipe as written. Set the real yield in Edit for devotee/piece calculations." });
    return { factor: f, desired: +desiredQty, yield: recipe.yield, groups: groups, warnings: warnings };
  }

  /* ------------------------------------------------------------ formatting */
  function fmtNum(n, dp) {
    if (n == null || !isFinite(n)) return "";
    var p = Math.pow(10, dp == null ? 2 : dp);
    var r = Math.round(n * p) / p;
    return String(r);
  }
  var FRACS = [[0, ""], [0.125, "⅛"], [0.25, "¼"], [1 / 3, "⅓"], [0.375, "⅜"], [0.5, "½"], [0.625, "⅝"], [2 / 3, "⅔"], [0.75, "¾"], [0.875, "⅞"], [1, ""]];
  function fmtFraction(n) {
    if (n == null || !isFinite(n)) return "";
    var whole = Math.floor(n + 1e-9), frac = n - whole, best = FRACS[0], err = 1;
    FRACS.forEach(function (fr) { var e = Math.abs(frac - fr[0]); if (e < err - 1e-9) { err = e; best = fr; } });
    if (best[0] === 1) { whole += 1; best = FRACS[0]; }
    if (!whole && !best[1]) return fmtNum(n, 2);
    var approx = err > 0.02 ? "≈" : "";
    return approx + (whole ? whole : "") + best[1];
  }
  function smartUnit(value, unit) {
    // promote g -> kg and ml -> L for readability
    if (unit === "g" && value >= 1000) return { v: value / 1000, u: "kg" };
    if (unit === "ml" && value >= 1000) return { v: value / 1000, u: "l" };
    if (unit === "kg" && value < 1) return { v: value * 1000, u: "g" };
    if (unit === "l" && value < 1) return { v: value * 1000, u: "ml" };
    if (unit === "mg" && value >= 1000) return { v: value / 1000, u: "g" };
    return { v: value, u: unit };
  }
  function roundFor(v, u, precision) {
    if (precision != null) return fmtNum(v, precision);
    if (u === "cup" || u === "tbsp" || u === "tsp") return fmtFraction(v);
    if (u === "kg" || u === "l") return fmtNum(v, v < 10 ? 2 : 1);
    if (u === "g" || u === "ml" || u === "mg") return v < 10 ? fmtNum(v, 1) : String(Math.round(v));
    if (u === "pcs" || u === "dozen" || (u && u.indexOf("x:") === 0)) return fmtNum(v, 1);
    return fmtNum(v, 2);
  }
  function fmtAmount(min, max, unit, precision) {
    if (min == null) return "";
    var a = smartUnit(min, unit), b = smartUnit(max == null ? min : max, unit);
    if (a.u !== b.u) a = { v: min / (unitInfo(b.u).f / unitInfo(unit).f), u: b.u };
    var lab = unitLabel(b.u, b.v);
    var txt = roundFor(a.v, a.u, precision);
    if (Math.abs(b.v - a.v) > 1e-9) txt += "–" + roundFor(b.v, b.u, precision);
    return txt + (lab ? " " + lab : "");
  }

  /* ----------------------------------------------------------- conversion */
  // ctx: { cupMl, custom: [{ingredient, grams, amount, unit}], recipeConv }
  function densityFor(name, ctx, conv) {
    var key = canonical(name);
    var custom = (ctx && ctx.custom) || [];
    for (var i = 0; i < custom.length; i++) {
      var c = custom[i];
      if (canonical(c.ingredient) === key && c.grams > 0) {
        var ui = unitInfo(c.unit, ctx);
        if (ui && ui.dim === "vol") return { gPerMl: c.grams / (c.amount * ui.f), source: "custom", label: "your saved measurement (" + c.label + ")" };
      }
    }
    if (conv && conv.gPerMl) return { gPerMl: conv.gPerMl, source: "recipe", label: "this recipe's own weight/volume" };
    if (REF_DENSITY[key] != null) return { gPerMl: REF_DENSITY[key], source: "reference", label: "approximate reference for " + key };
    return null;
  }

  function convert(value, from, to, name, ctx, conv) {
    var fu = unitInfo(from, ctx), tu = unitInfo(to, ctx);
    if (!fu || !tu) return { error: "Unknown unit." };
    if (fu.dim === tu.dim) return { value: value * fu.f / tu.f, source: "exact" };
    if ((fu.dim === "mass" && tu.dim === "vol") || (fu.dim === "vol" && tu.dim === "mass")) {
      var d = densityFor(name, ctx, conv);
      if (!d) return { error: "Need a weight-to-volume measurement for " + (name || "this ingredient") + ". Save one in Calculator → My measures." };
      var g = fu.dim === "mass" ? value * fu.f : value * fu.f * d.gPerMl;
      var out = tu.dim === "mass" ? g / tu.f : g / d.gPerMl / tu.f;
      return { value: out, source: d.source, note: d.label };
    }
    return { error: "Cannot convert " + fu.label + " to " + tu.label + "." };
  }

  // Converts a scaled ingredient for display. mode: written | metric | cups
  function displayIngredient(s, mode, ctx) {
    var res = { text: "", note: "", source: null };
    if (s.kind === "info") { res.text = s.note; return res; }
    if (s.kind === "taste") { res.text = s.min != null ? fmtAmount(s.min, s.max, s.unit) + " (to taste)" : "According to taste"; return res; }
    if (s.kind === "asreq") { res.text = "As required"; return res; }
    if (s.kind !== "quantity") { res.text = "—"; return res; }
    var unit = s.unit, min = s.min, max = s.max, info = unitInfo(unit, ctx);
    var target = null;
    if (mode === "metric" && info) {
      if (unit === "cup" || unit === "tbsp" || unit === "tsp") {
        var d = densityFor(s.name, ctx, s.ref && s.ref.conv);
        target = d && d.source !== "reference" ? "g" : (d && /flour|maida|atta|besan|suji|sugar|salt|powder|soda|yeast|spice|masala/i.test(s.name) ? "g" : "ml");
      }
    } else if (mode === "cups" && info) {
      if (info.dim === "mass" || info.dim === "vol") {
        var ml = info.dim === "vol" ? min * info.f : null;
        if (info.dim === "mass") { var c = convert(min, unit, "ml", s.name, ctx, s.ref && s.ref.conv); ml = c.error ? null : c.value; }
        if (ml != null) target = ml >= cupMl(ctx) / 4 ? "cup" : ml >= 15 ? "tbsp" : "tsp";
      }
    }
    if (target && target !== unit) {
      var a = convert(min, unit, target, s.name, ctx, s.ref && s.ref.conv), b = convert(max, unit, target, s.name, ctx, s.ref && s.ref.conv);
      if (!a.error && !b.error) {
        res.text = fmtAmount(a.value, b.value, target, null);
        if (a.source !== "exact") { res.source = a.source; res.note = a.note; }
        return res;
      }
      res.note = a.error;
    }
    res.text = fmtAmount(min, max, unit, s.ref && s.ref.precision);
    return res;
  }

  /* ------------------------------------------------------------ fractions */
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a || 1; }
  function frac(n, d) { if (d < 0) { n = -n; d = -d; } var g = gcd(n, d); return { n: n / g, d: d / g }; }
  function toFrac(x) {
    var s = String(x);
    if (s.indexOf("e") >= 0) { var dd = 1e6; return frac(Math.round(x * dd), dd); }
    var dp = (s.split(".")[1] || "").length, d = Math.pow(10, dp);
    return frac(Math.round(x * d), d);
  }
  // Safe calculator for "3/4 + 1/8", "2½ × 3", "(1 1/2 + ¾) / 2". No eval.
  function calcFraction(expr) {
    var s = normDigits(String(expr)).replace(/×|x(?=\s*[\d(½¼¾⅓⅔⅛])/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
    // mixed numbers "1 1/2" -> (1+1/2); "2½" -> (2+1/2); lone vulgar fractions
    s = s.replace(/(\d+)\s+(\d+)\/(\d+)/g, "($1+$2/$3)");
    s = s.replace(/(\d*)([½⅓⅔¼¾⅛⅜⅝⅞⅕⅙])/g, function (_, w, v) {
      var map = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8", "⅕": "1/5", "⅙": "1/6" };
      return "(" + (w ? w + "+" : "") + map[v] + ")";
    });
    var toks = s.match(/\d+(?:\.\d+)?|[-+*/()]|\S/g) || [], pos = 0;
    function peek() { return toks[pos]; }
    function next() { return toks[pos++]; }
    function add(a, b) { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
    function mul(a, b) { return frac(a.n * b.n, a.d * b.d); }
    function expr0() {
      var v = term();
      while (peek() === "+" || peek() === "-") { var op = next(), r = term(); v = op === "+" ? add(v, r) : add(v, { n: -r.n, d: r.d }); }
      return v;
    }
    function term() {
      var v = factor();
      while (peek() === "*" || peek() === "/") {
        var op = next(), r = factor();
        if (op === "/") { if (r.n === 0) throw new Error("Cannot divide by zero."); v = mul(v, { n: r.d, d: r.n }); } else v = mul(v, r);
      }
      return v;
    }
    function factor() {
      var t = next();
      if (t === "-") { var f = factor(); return { n: -f.n, d: f.d }; }
      if (t === "(") { var v = expr0(); if (next() !== ")") throw new Error("Missing )"); return v; }
      if (t != null && /^\d/.test(t)) return toFrac(parseFloat(t));
      throw new Error("Could not read \"" + (t || "") + "\".");
    }
    var r = expr0();
    if (pos < toks.length) throw new Error("Could not read \"" + toks[pos] + "\".");
    r = frac(r.n, r.d);
    var value = r.n / r.d;
    var whole = Math.trunc(r.n / r.d), rem = Math.abs(r.n % r.d);
    var mixed = r.d === 1 ? String(r.n) : (whole ? whole + " " : (r.n < 0 ? "-" : "")) + rem + "/" + r.d;
    return { value: value, fraction: r.d === 1 ? String(r.n) : r.n + "/" + r.d, mixed: mixed, decimal: fmtNum(value, 4) };
  }

  /* ---------------------------------------------- availability (reverse) */
  function sameDimAmount(qty, unit, targetUnit, name, ctx, conv) {
    if (unit === targetUnit) return { value: qty };
    return convert(qty, unit, targetUnit, name, ctx, conv);
  }
  // available: [{name, qty, unit}]
  function maxYield(recipe, available, ctx) {
    var ings = allIngredients(recipe).filter(function (i) { return i.kind === "quantity"; });
    var rows = [], unmatched = [];
    available.forEach(function (a) {
      var key = canonical(a.name);
      var matches = ings.filter(function (i) { return canonical(i.name) === key; });
      if (!matches.length) { unmatched.push(a.name); return; }
      // total requirement of this ingredient across groups, in the available unit
      var need = 0, err = null, ranged = false, used = 0;
      matches.forEach(function (i) {
        var c = sameDimAmount(i.min, i.unit, a.unit, i.name, ctx, i.conv);
        if (c.error) err = c.error; else { need += c.value; used++; }
        if (i.max !== i.min) ranged = true;
      });
      if (!used) { rows.push({ name: a.name, error: err }); return; }
      if (!(need > 0)) return;
      rows.push({ name: matches[0].name, have: a.qty, unit: a.unit, needPerYield: need, factor: a.qty / need, ranged: ranged });
    });
    var ok = rows.filter(function (r) { return r.factor != null; });
    if (!ok.length) return { ok: false, rows: rows, unmatched: unmatched, message: unmatched.length ? "None of these ingredients are in " + recipe.name + "." : "Could not compare these amounts." };
    var lim = ok.reduce(function (m, r) { return r.factor < m.factor ? r : m; });
    var y = recipe.yield || { qty: 1, unit: "batches" };
    var raw = lim.factor * y.qty;
    // whole devotees/pieces/breads; a batch, kg or litre can be partial
    var complete = COUNTABLE_YIELDS.indexOf(y.unit) >= 0 ? Math.floor(raw + 1e-9) : Math.floor(raw * 100 + 1e-9) / 100;
    return { ok: true, factor: lim.factor, limiting: lim, rows: rows, unmatched: unmatched, rawYield: raw, completeYield: complete, yieldUnit: y.unit, yieldLabel: y.label };
  }

  /* ----------------------------------------------------------- batches */
  // {total, perBatch, units, prepMin, cookMin, gapMin, start:"HH:MM"}
  function batchPlan(o) {
    var total = +o.total, per = +o.perBatch, units = Math.max(1, Math.floor(+o.units || 1));
    if (!(total > 0) || !(per > 0)) return { error: "Enter the total quantity and how much fits in one batch." };
    var batches = Math.ceil(total / per - 1e-9);
    var full = Math.floor(total / per + 1e-9);
    var remainder = Math.round((total - full * per) * 1000) / 1000;
    var rounds = Math.ceil(batches / units);
    var prep = +o.prepMin || 0, cook = +o.cookMin || 0, gap = +o.gapMin || 0;
    var startMin = null;
    if (o.start && /^\d{1,2}:\d{2}$/.test(o.start)) { var p = o.start.split(":"); startMin = +p[0] * 60 + +p[1]; }
    var schedule = [], t = prep, left = total;
    for (var r = 0; r < rounds; r++) {
      var inRound = Math.min(units, batches - r * units), qty = 0;
      for (var k = 0; k < inRound; k++) { var q = Math.min(per, left); qty += q; left -= q; }
      schedule.push({ round: r + 1, batches: inRound, qty: Math.round(qty * 1000) / 1000, startMin: t, endMin: t + cook });
      t += cook + gap;
    }
    var totalMin = schedule.length ? schedule[schedule.length - 1].endMin : prep;
    function clock(m) { if (startMin == null) return null; var x = (startMin + m) % 1440; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(Math.round(x % 60)).padStart(2, "0"); }
    schedule.forEach(function (s) { s.startClock = clock(s.startMin); s.endClock = clock(s.endMin); });
    return { batches: batches, fullBatches: full, remainder: remainder, rounds: rounds, totalMin: totalMin, finishClock: clock(totalMin), schedule: schedule };
  }

  /* ---------------------------------------------------------------- cost */
  // price: {amount, per: "kg"|"g"|"l"|"ml"|"pcs"|"dozen"|"x:packet", perQty}
  function costOf(qty, unit, name, price, ctx, conv) {
    if (!price || !(price.amount >= 0)) return { error: "no price" };
    var perQty = +price.perQty || 1;
    var c = sameDimAmount(qty, unit, price.per, name, ctx, conv);
    if (c.error) return { error: "price is per " + unitLabel(price.per) + ", recipe uses " + unitLabel(unit) };
    return { cost: c.value / perQty * price.amount };
  }
  function recipeCost(scaled, prices, ctx) {
    var lines = [], total = 0, missing = [];
    scaled.groups.forEach(function (g) {
      g.items.forEach(function (s) {
        if (s.kind !== "quantity") return;
        var p = prices[canonical(s.name)];
        if (!p) { missing.push(s.name); return; }
        var c = costOf((s.min + s.max) / 2, s.unit, s.name, p, ctx, s.ref && s.ref.conv);
        if (c.error) { missing.push(s.name + " (" + c.error + ")"); return; }
        total += c.cost; lines.push({ name: s.name, cost: c.cost });
      });
    });
    return { total: total, lines: lines, missing: missing };
  }

  /* -------------------------------------------------------- aggregation */
  // items: scaled ingredients from several recipes -> combined shopping list
  function aggregate(entries, ctx) {
    var map = {}, order = [], loose = [];
    entries.forEach(function (e) {
      var s = e.item;
      if (s.kind === "info") return;
      var key = canonical(s.name);
      if (s.kind !== "quantity") { loose.push({ name: s.name, from: e.from, kind: s.kind, key: key }); return; }
      var info = unitInfo(s.unit, ctx);
      var dim = info ? info.dim : "x:" + s.unit;
      var k = key + "|" + dim;
      if (!map[k]) { map[k] = { key: key, name: s.name, dim: dim, unit: s.unit, min: 0, max: 0, from: [], baseUnit: null }; order.push(k); }
      var m = map[k];
      var base = dim === "mass" ? "g" : dim === "vol" ? "ml" : dim === "count" ? "pcs" : s.unit;
      m.baseUnit = base;
      var f = info ? info.f / (unitInfo(base, ctx) ? unitInfo(base, ctx).f : 1) : 1;
      m.min += s.min * f; m.max += s.max * f;
      if (m.from.indexOf(e.from) < 0) m.from.push(e.from);
    });
    var list = order.map(function (k) { var m = map[k]; return { key: m.key, name: m.name, min: m.min, max: m.max, unit: m.baseUnit, text: fmtAmount(m.min, m.max, m.baseUnit), from: m.from }; });
    // merge "as required" items that are not already in the list
    var seen = {};
    var extra = loose.filter(function (l) {
      if (list.some(function (x) { return x.key === l.key; })) return false;
      if (seen[l.key]) { seen[l.key].from.push(l.from); return false; }
      seen[l.key] = { name: l.name, from: [l.from] }; return true;
    }).map(function (l) { return seen[l.key]; });
    list.sort(function (a, b) { return categoryOf(a.name).localeCompare(categoryOf(b.name)) || a.name.localeCompare(b.name); });
    return { list: list, unquantified: extra };
  }

  /* ----------------------------------------------- feast planning */
  // items: [{recipe, perDevotee (in yield units), servesPerYield (when yield unit is batches)}]
  function planFeast(o, ctx) {
    var devotees = +o.devotees || 0, buffer = +o.bufferPct || 0;
    var results = o.items.map(function (it) {
      var r = it.recipe, y = r.yield;
      var target;
      if (y.unit === "devotees" || y.unit === "servings") target = devotees * (+it.perDevotee || 1);
      else if (y.unit === "batches" || y.unit === "kg" || y.unit === "litres" || y.unit === "custom") {
        var serves = +it.servesPerYield; // devotees served by the original yield
        target = serves > 0 ? devotees / serves * y.qty : null;
      } else target = devotees * (+it.perDevotee || 1); // pieces, breads, cupcakes...
      if (target == null) return { recipe: r, error: "Set how many devotees one " + (y.qty + " " + y.unit) + " serves." };
      target = target * (1 + buffer / 100);
      if (COUNTABLE_YIELDS.indexOf(y.unit) >= 0 && y.unit !== "devotees" && y.unit !== "servings") target = Math.ceil(target - 1e-9);
      return { recipe: r, target: target, scaled: scaleRecipe(r, target) };
    });
    var entries = [];
    results.forEach(function (res) { if (res.scaled) res.scaled.groups.forEach(function (g) { g.items.forEach(function (s) { entries.push({ item: s, from: res.recipe.name }); }); }); });
    return { results: results, shopping: aggregate(entries, ctx) };
  }

  /* --------------------------------------------- cooking cues from text */
  function extractCues(recipe) {
    var temps = [], times = [];
    allSteps(recipe).forEach(function (st, idx) {
      var t = normDigits(st.text);
      var m, re = /(\d+(?:\s*[–-]\s*\d+)?)\s*°\s*C/g;
      while ((m = re.exec(t))) temps.push({ step: idx, text: m[1].replace(/\s+/g, "") + "°C", context: st.text });
      re = /(\d+(?:\s*[–-]\s*\d+)?)\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/gi;
      while ((m = re.exec(t))) {
        var nums = m[1].split(/[–-]/).map(Number), unit = m[2].toLowerCase();
        var mult = /^h/.test(unit) ? 60 : /^s/.test(unit) ? 1 / 60 : 1;
        var kind = /\b(rest|proof|soak|keep|cool)\b/i.test(t) ? "rest" : /\b(fry|bake|cook|boil|roast|sauté|saute)\b/i.test(t) ? "cook" : "time";
        times.push({ step: idx, min: nums[0] * mult, max: (nums[1] || nums[0]) * mult, text: m[0], kind: kind, context: st.text });
      }
    });
    (recipe.groups || []).forEach(function (g) { g.items.forEach(function (i) { if (i.kind === "info" && /min/i.test(i.note)) { var r = parseRange(i.note); if (r) times.push({ step: null, min: r.min, max: r.max, text: i.note, kind: "cook", context: i.name + ": " + i.note }); } }); });
    if (recipe.table) recipe.table.rows.forEach(function (row) { temps.push({ step: null, text: row[1], context: row[0] + " (" + row[2] + ")" }); });
    return { temps: temps, times: times };
  }

  /* --------------------------------------------- devotional checks */
  var DEFAULT_DEVOTIONAL = {
    noOnionGarlic: true,
    forbidden: ["meat", "chicken", "mutton", "fish", "egg", "eggs", "prawn", "gelatin", "gelatine", "lard"],
    onionGarlic: ["onion", "garlic", "pyaz", "pyaaz", "lahsun", "lehsun", "shallot", "leek", "chives", "प्याज", "लहसुन"],
    ekadashiEnabled: true,
    ekadashiAvoid: ["rice", "maida", "atta", "wheat", "suji", "semolina", "besan", "gram flour", "dal", "daal", "chana", "matar", "peas", "beans", "corn", "corn flour", "soya", "urad", "moong", "arhar", "rajma", "poha", "oats", "bread", "biscuit", "hing", "asafoetida"],
    cheeseNote: true
  };
  function devotionalCheck(recipe, cfg) {
    cfg = cfg || DEFAULT_DEVOTIONAL;
    var names = allIngredients(recipe).map(function (i) { return i.name.toLowerCase(); }).join(" | ") + " | " + allSteps(recipe).map(function (s) { return s.text.toLowerCase(); }).join(" | ");
    function hits(list) { return (list || []).filter(function (w) { return new RegExp("(^|[^a-z])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z]|$)", "i").test(names); }); }
    var out = { forbidden: hits(cfg.forbidden), onionGarlic: cfg.noOnionGarlic ? hits(cfg.onionGarlic) : [], ekadashi: cfg.ekadashiEnabled ? hits(cfg.ekadashiAvoid) : [], cheese: cfg.cheeseNote && /\bcheese\b/i.test(names) };
    out.ekadashiOk = cfg.ekadashiEnabled ? out.ekadashi.length === 0 : null;
    return out;
  }

  /* ------------------------------------------------- search */
  function searchRecipes(recipes, q) {
    q = String(q || "").toLowerCase().trim();
    if (!q) return recipes.slice();
    var key = canonical(q);
    return recipes.map(function (r) {
      var score = 0, n = r.name.toLowerCase();
      if (n === q) score += 100;
      if (n.indexOf(q) >= 0) score += 50;
      if ((r.category || "").toLowerCase().indexOf(q) >= 0) score += 20;
      allIngredients(r).forEach(function (i) { if (canonical(i.name) === key) score += 15; else if (i.name.toLowerCase().indexOf(q) >= 0) score += 8; });
      q.split(/\s+/).forEach(function (w) { if (w.length > 2 && n.indexOf(w) >= 0) score += 10; });
      return { r: r, score: score };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; }).map(function (x) { return x.r; });
  }

  /* --------------------------------------------- text output */
  function recipeText(recipe, scaled, mode, ctx, opts) {
    opts = opts || {};
    var L = [];
    var b = opts.whatsapp ? "*" : "";
    L.push(b + recipe.name + b + (recipe.category ? " (" + recipe.category + ")" : ""));
    var y = recipe.yield;
    if (scaled && scaled.factor != null && scaled.factor !== 1) L.push("For " + fmtNum(scaled.desired, 2) + " " + yieldName(y, scaled.desired) + " (book: " + fmtNum(y.qty, 2) + " " + yieldName(y, y.qty) + ", ×" + fmtNum(scaled.factor, 3) + ")");
    else L.push("Makes " + fmtNum(y.qty, 2) + " " + yieldName(y, y.qty));
    (scaled ? scaled.groups : []).forEach(function (g) {
      L.push(""); L.push(b + g.title + b);
      g.items.forEach(function (s) {
        var d = displayIngredient(s, mode, ctx);
        L.push("• " + s.name + (s.kind === "info" ? ": " : " – ") + d.text + (s.optional ? " (optional)" : "") + (s.note ? " (" + s.note + ")" : ""));
      });
    });
    if (opts.steps !== false) {
      (recipe.stepGroups || []).forEach(function (g) {
        L.push(""); L.push(b + g.title + b);
        g.steps.forEach(function (st, i) { L.push((i + 1) + ". " + st); });
      });
      if (recipe.note) { L.push(""); L.push("Note: " + recipe.note); }
      if (recipe.missing) { L.push(""); L.push("Not in the book: " + recipe.missing); }
    }
    L.push(""); L.push("— Bhoga Recipes");
    return L.join("\n");
  }
  function yieldName(y, n) {
    if (!y) return "";
    if (y.unit === "custom") return y.label || "units";
    var u = y.unit;
    if (Math.abs(n - 1) < 1e-9) u = { devotees: "devotee", servings: "serving", pieces: "piece", breads: "bread", cupcakes: "cupcake", bowls: "bowl", plates: "plate", batches: "batch", packets: "packet", kg: "kg", litres: "litre" }[u] || u;
    return u + (y.label && y.unit !== "custom" ? " (" + y.label + ")" : "");
  }

  return {
    UNITS: UNITS, YIELD_UNITS: YIELD_UNITS, COUNTABLE_YIELDS: COUNTABLE_YIELDS, REF_DENSITY: REF_DENSITY, DEFAULT_DEVOTIONAL: DEFAULT_DEVOTIONAL,
    unitKey: unitKey, unitInfo: unitInfo, unitLabel: unitLabel, normDigits: normDigits,
    parseNumber: parseNumber, parseRange: parseRange, parseQtyUnit: parseQtyUnit,
    canonical: canonical, categoryOf: categoryOf, isSensitive: isSensitive,
    parseIngredientLine: parseIngredientLine, parseIngredientLines: parseIngredientLines, splitBookLine: splitBookLine,
    fromBook: fromBook, allIngredients: allIngredients, allSteps: allSteps,
    scaleFactor: scaleFactor, scaleIngredient: scaleIngredient, scaleRecipe: scaleRecipe,
    fmtNum: fmtNum, fmtFraction: fmtFraction, fmtAmount: fmtAmount, smartUnit: smartUnit,
    densityFor: densityFor, convert: convert, displayIngredient: displayIngredient,
    calcFraction: calcFraction, maxYield: maxYield, batchPlan: batchPlan,
    costOf: costOf, recipeCost: recipeCost, aggregate: aggregate, planFeast: planFeast,
    extractCues: extractCues, devotionalCheck: devotionalCheck, searchRecipes: searchRecipes,
    recipeText: recipeText, yieldName: yieldName
  };
});
