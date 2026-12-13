/*
 * Bhoga AI Assistant.
 * 1) Offline engine (always available): understands common requests in English, Hindi,
 *    Hinglish and Nepali and answers with the deterministic BhogaEngine.
 * 2) Optional online AI (Gemini / OpenAI / an OpenAI-compatible backend) for free conversation.
 *    The model must call the same engine tools for every number; it never edits recipes.
 * Every answer is labelled: from your recipe book, calculated, or a general suggestion.
 */
var BhogaAI = (function (E, S) {
  "use strict";

  /* ------------------------------------------------------------ language */
  function detectLang(t) {
    var deva = /[ऀ-ॿ]/.test(t);
    if (deva) {
      if (/(छ|छन्|गर्नु|गर्न|मसँग|जना|कति|चाहियो|बनाउने|बनाउन|सक्छु|भयो|हुन्छ|लागि|को लागि)/.test(t) && !/(है|हैं|के लिए|मेरे|कितना|कितने|चाहिए)/.test(t)) return "ne";
      return "hi";
    }
    if (/\b(ke liye|banana|banani|banana hai|kitna|kitne|mere paas|mere pas|bhakt|bhakton|logo|log ke|chahiye|kya|kaise|nahi|hai|karo|batao|banaye|bataiye)\b/i.test(t)) return "hinglish";
    if (/\b(garnu|chha|cha|jana|masanga|kati|banauna|lagi|chahiyo)\b/i.test(t)) return "ne-latin";
    return "en";
  }
  var LEAD = {
    scaled: { en: "Here are the ingredients", hi: "यह रही सामग्री", hinglish: "Yeh rahi saamagri", ne: "सामग्री यहाँ छ", "ne-latin": "Samagri yaha chha" },
    notFound: { en: "I could not find that in your recipe book.", hi: "यह आपकी रेसिपी बुक में नहीं मिला।", hinglish: "Yeh aapki recipe book mein nahi mila.", ne: "यो तपाईंको रेसिपी पुस्तकमा भेटिएन।", "ne-latin": "Yo tapai ko recipe book ma bhetiyena." },
    help: { en: "Ask me to scale a recipe, convert units, plan a feast, make a shopping list, or check what you can cook.", hi: "मुझसे रेसिपी बढ़ाने-घटाने, नाप बदलने, भोज योजना, खरीदारी सूची या उपलब्ध सामान से क्या बने — पूछिए।", hinglish: "Recipe scale karna, unit convert karna, feast plan, shopping list ya kya ban sakta hai — poochiye.", ne: "रेसिपी मात्रा, नाप परिवर्तन, भोज योजना, किनमेल सूची वा के बनाउन सकिन्छ — सोध्नुहोस्।", "ne-latin": "Recipe scale, unit convert, feast plan, shopping list — sodhnuhos." }
  };
  function lead(k, lang) { var m = LEAD[k]; return (m && (m[lang] || m.en)) || ""; }

  /* ------------------------------------------------------- recipe finding */
  var ALIASES = {
    "samosa": ["samosa", "samose", "samosas", "समोसा", "समोसे"],
    "balusahi": ["balusahi", "balushahi", "balushai", "बालूशाही", "बालुशाही", "बालुसाही"],
    "upama": ["upama", "upma", "उपमा"],
    "potato-chips": ["potato chips", "aloo chips", "chips", "आलू चिप्स", "चिप्स"],
    "besan-bhujri": ["besan bhujri", "bhujri", "bhujia", "bhujiya", "namkeen", "भुजिया", "भुजरी"],
    "momfali-chakhna": ["momfali chakhna", "chakhna", "masala peanut", "चखना"],
    "tomato-soup": ["tomato soup", "soup", "टमाटर सूप", "सूप"],
    "spring-roll": ["spring roll", "spring rolls", "स्प्रिंग रोल"],
    "chilli-paneer": ["chilli paneer", "chili paneer", "chilly paneer", "चिली पनीर"],
    "feast-25": ["food for 25 devotees", "sunday feast", "feast", "full meal", "भोज", "भोजन"]
  };
  // Dishes that exist as sections of "Food for 25 Devotees"
  var SECTION_ALIASES = {
    "Rice": ["rice", "chawal", "चावल", "भात", "chamal"],
    "Arhar daal": ["arhar daal", "arhar dal", "dal", "daal", "दाल"],
    "Matar paneer": ["matar paneer", "mutter paneer", "मटर पनीर"],
    "Mix sabji": ["mix sabji", "mix veg", "sabji", "sabzi", "subji", "सब्जी", "तरकारी", "tarkari"],
    "Saag": ["saag", "साग"],
    "Bhetal": ["bhetal"],
    "Kheer": ["kheer", "खीर"]
  };
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function hasWord(text, w) { return new RegExp("(^|[^a-z\\u0900-\\u097f])" + escRe(w) + "($|[^a-z\\u0900-\\u097f])", "i").test(text); }

  function feastSectionRecipe(title) {
    var f = S.get("feast-25");
    if (!f) return null;
    var g = f.groups.filter(function (x) { return x.title.toLowerCase() === title.toLowerCase(); })[0];
    if (!g) return null;
    return { id: "feast-25#" + g.title, name: g.title + " (from Food for 25 Devotees)", category: "Feast", yield: f.yield, groups: [g], stepGroups: [], source: "book", isSection: true };
  }

  // Finds every recipe mentioned in the text. Returns [{recipe, alias}]
  function findRecipes(text) {
    var t = text.toLowerCase(), found = [], used = [];
    function claim(alias) {
      // do not let "paneer" in "chilli paneer" be matched twice
      for (var i = 0; i < used.length; i++) if (used[i].indexOf(alias) >= 0) return false;
      used.push(alias); return true;
    }
    var cands = [];
    S.list().forEach(function (r) {
      var names = (ALIASES[r.id] || []).concat([r.name.toLowerCase()]);
      names.forEach(function (a) { cands.push({ alias: a.toLowerCase(), get: function () { return r; } }); });
    });
    Object.keys(SECTION_ALIASES).forEach(function (title) {
      SECTION_ALIASES[title].forEach(function (a) { cands.push({ alias: a, get: function () { return feastSectionRecipe(title); }, section: true }); });
    });
    cands.sort(function (a, b) { return b.alias.length - a.alias.length; });
    cands.forEach(function (c) {
      if (hasWord(t, c.alias) && claim(c.alias)) {
        var r = c.get();
        if (r && !found.some(function (f) { return f.recipe.id === r.id; })) found.push({ recipe: r, alias: c.alias, section: !!c.section });
      }
    });
    // keep the order the user wrote them in
    found.sort(function (a, b) { return t.indexOf(a.alias) - t.indexOf(b.alias); });
    // "feast" + a specific dish: prefer the dishes
    if (found.length > 1) found = found.filter(function (f) { return f.recipe.id !== "feast-25"; });
    return found;
  }

  /* ------------------------------------------------------- numbers in text */
  var YIELD_WORDS = [
    [/^(devotees?|bhakt\w*|भक्त\w*|vaishnav\w*|log|logo|logon|लोग\w*|people|persons?|guests?|जना|jana|मानिस|व्यक्ति|prabhus?|matajis?)$/i, "devotees"],
    [/^(servings?|serves|portions?)$/i, "servings"],
    [/^(pieces?|pcs|पीस|वटा|ota|piece)$/i, "pieces"],
    [/^(breads?|loaf|loaves|ब्रेड)$/i, "breads"],
    [/^(cupcakes?|muffins?|कपकेक)$/i, "cupcakes"],
    [/^(packets?|packs?|पैकेट)$/i, "packets"],
    [/^(plates?|प्लेट)$/i, "plates"],
    [/^(bowls?|katori)$/i, "bowls"],
    [/^(batch|batches|बैच)$/i, "batches"]
  ];
  function yieldWord(w) { for (var i = 0; i < YIELD_WORDS.length; i++) if (YIELD_WORDS[i][0].test(w)) return YIELD_WORDS[i][1]; return null; }

  function tokens(text) { return E.normDigits(text).replace(/(\d),(\d{3})/g, "$1$2").match(/[0-9]+(?:\.[0-9]+)?[½¼¾]?|[½¼¾]|[a-zऀ-ॿ]+(?:[ऀ-ॿ]*)|\S/gi) || []; }

  var KNOWN = null;
  function knownIngredients() {
    if (KNOWN) return KNOWN;
    KNOWN = {};
    S.list().forEach(function (r) { E.allIngredients(r).forEach(function (i) { KNOWN[E.canonical(i.name)] = i.name; }); });
    Object.keys(E.REF_DENSITY).forEach(function (k) { KNOWN[k] = k; });
    ["yeast", "paneer", "maida", "atta", "besan", "suji", "sugar", "ghee", "butter", "milk", "curd", "rice", "potato", "tomato", "oil", "salt", "cashew", "raisins", "cardamom"].forEach(function (k) { KNOWN[E.canonical(k)] = k; });
    return KNOWN;
  }

  // Finds "500 g paneer", "2 kg of maida", "२ किलो मैदा", "100 grams yeast"
  function findAmounts(text) {
    var tk = tokens(text), out = [];
    for (var i = 0; i < tk.length; i++) {
      var n = E.parseNumber(tk[i]);
      if (n == null) continue;
      var unit = tk[i + 1] ? E.unitKey(tk[i + 1]) : null;
      if (!unit) continue;
      var j = i + 2;
      if (tk[j] && /^(of|ka|ki|ke|का|की|के)$/i.test(tk[j])) j++;
      var known = knownIngredients(), name = null, span = 0, key = null;
      // shortest known name first; take a longer one only if it is a different known ingredient ("rock salt")
      for (var len = 1; len <= 3; len++) {
        var words = tk.slice(j, j + len);
        if (words.length < len || words.some(function (w) { return !/^[a-zऀ-ॿ]+$/i.test(w); })) break;
        var phrase = words.join(" "), c = E.canonical(phrase);
        if (known[c] && (!name || c !== key)) { name = phrase; span = len; key = c; }
      }
      if (name) { out.push({ name: name, qty: n, unit: unit, key: E.canonical(name) }); i = j + span - 1; }
    }
    return out;
  }
  // "for 10 devotees", "100 cupcakes", "3 breads", "150 भक्त"
  function findTarget(text) {
    var tk = tokens(text);
    for (var i = 0; i < tk.length; i++) {
      var n = E.parseNumber(tk[i]);
      if (n == null) continue;
      var w = tk[i + 1] || "";
      var yw = yieldWord(w);
      if (yw) return { qty: n, unit: yw };
      if (E.unitKey(w) === "kg" || E.unitKey(w) === "l") {
        // "5 kg of X" is an ingredient amount unless nothing follows
        var nxt = tk[i + 2] || "";
        if (!nxt || /^(of|ka|का)$/i.test(nxt) === false && !knownIngredients()[E.canonical(nxt)]) return { qty: n, unit: E.unitKey(w) === "kg" ? "kg" : "litres" };
      }
    }
    // bare number: "for 20", "now 40", "20 ke liye"
    var m = E.normDigits(text).match(/(?:for|now|make it|ke liye|के लिए|को लागि|lagi|=)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:ke liye|के लिए|को लागि|lagi)/i);
    if (m) return { qty: parseFloat(m[1] || m[2]), unit: null };
    return null;
  }

  /* --------------------------------------------------- general knowledge */
  // General cooking guidance (not from the book). Always labelled as a suggestion.
  var TIPS = [
    { re: /(bread|pav|bun|ब्रेड|रोटी|roti|naan).*(soft|hard|dense|tight|not rising|rise|फूल|नरम|सख्त|kadak|karak)|(soft|hard|dense).*(bread|bun|pav)/i, title: "Bread not soft",
      tips: ["Check the yeast is fresh: it should foam in warm (not hot) water with a little sugar in 5–10 minutes.", "Keep concentrated salt and sugar from touching the yeast directly; mix salt into the flour first.", "Knead longer until the dough is smooth and stretches thin without tearing.", "Let it rise in a warm place until about double; under-proofed bread is dense.", "A slightly wetter dough and a little fat (butter/oil/milk) give a softer crumb.", "Do not over-bake; cover the hot bread with a cloth to keep the crust soft."] },
    { re: /(dough|आटा|aata).*(sticky|chipchip|चिपचिप)|sticky dough/i, title: "Sticky dough",
      tips: ["Rest the dough 10–15 minutes; flour absorbs water over time.", "Oil your hands instead of adding much more flour.", "Add water little by little next time — the book's water amounts are often given as a range."] },
    { re: /(balusahi|balushahi|बालूशाही).*(hard|crack|kadak|oily|tut|break|फट)|(hard|crack).*(balusahi|balushahi)/i, title: "Balusahi problems",
      tips: ["Mix the dough lightly; do not knead (kneading makes them hard).", "Fry on low heat (the book says 120–130°C) so they cook through slowly.", "Small cracks on the edges are normal; deep cracks mean too much ghee or too dry a dough."] },
    { re: /(samosa|समोसा).*(bubble|crisp|soft|oily|chhale|छाले)|(bubble|crisp).*(samosa)/i, title: "Samosa crust",
      tips: ["Use a stiff dough with enough ghee rubbed into the flour (moyan).", "Rest the dough 20–30 minutes.", "Start frying in warm (not hot) oil on low flame; high heat makes bubbles."] },
    { re: /(chips|चिप्स).*(oily|crisp|soggy|soft|black|brown)/i, title: "Potato chips",
      tips: ["Wash off the starch well (the book says at least 4 times).", "Dry the slices fully on a cloth before frying.", "Keep the oil at the right temperature (book: 170°C) and fry in small batches so it does not drop."] },
    { re: /(puri|poori|पूरी).*(puff|fool|फूल|oily|flat)/i, title: "Puri not puffing",
      tips: ["Make a stiff dough and roll evenly — thin spots stop puffing.", "Oil must be hot before the puri goes in; press gently with the slotted spoon."] },
    { re: /(kheer|खीर).*(thin|patla|curdle|phat|फट)/i, title: "Kheer",
      tips: ["Thin kheer: simmer longer, stirring, to reduce the milk.", "Curdling: add sugar only after the rice is cooked and the heat is low; avoid sour ingredients."] },
    { re: /(upma|upama|halwa|हलवा|उपमा).*(lump|gutthi|गुठली|गाठ)/i, title: "Lumps",
      tips: ["Add the roasted suji slowly in a thin stream while stirring continuously (as the book says)."] },
    { re: /(cake|cupcake|muffin|केक).*(dense|hard|sink|crack|flat|rise)/i, title: "Cakes and cupcakes",
      tips: ["Check the baking powder/soda is fresh.", "Do not over-mix after adding flour.", "Preheat the oven fully; do not open the door in the first 15 minutes.", "Fill moulds only about ⅔."] },
    { re: /(rice|chawal|चावल|भात).*(sticky|mushy|gila|गीला)/i, title: "Rice sticky",
      tips: ["Wash the rice until the water is clear.", "Measure water carefully and rest the cooked rice covered for 5 minutes before fluffing."] },
    { re: /(salt|namak|नमक).*(too much|jyada|ज़्यादा|ज्यादा|zyada|more)/i, title: "Too much salt",
      tips: ["Add more of the unsalted base (vegetables, dal, water/milk where it suits).", "A little lemon or a pinch of sugar can balance taste in some dishes."] }
  ];

  /* ---------------------------------------------------------- reply build */
  function reply() { return { blocks: [], suggestions: [], ctx: null }; }
  function src(r, kind) { r.blocks.push({ type: "source", kind: kind }); }
  function text(r, t) { r.blocks.push({ type: "text", text: t }); }

  function scaledBlock(recipe, scaled, mode) {
    var ctx = ctxConv();
    return {
      type: "ingredients", recipeId: recipe.isSection ? null : recipe.id, title: recipe.name,
      subtitle: E.fmtNum(scaled.desired, 2) + " " + E.yieldName(recipe.yield, scaled.desired) + " · book yield " + E.fmtNum(recipe.yield.qty, 2) + " " + E.yieldName(recipe.yield, recipe.yield.qty) + " · ×" + E.fmtNum(scaled.factor, 3),
      groups: scaled.groups.map(function (g) {
        return { title: g.title, items: g.items.map(function (s) { var d = E.displayIngredient(s, mode || "written", ctx); return { name: s.name, amount: d.text, note: [s.optional ? "optional" : "", s.note, d.source ? "≈ " + d.note : ""].concat(s.warn).filter(Boolean).join(" · "), flag: s.kind === "unspecified" }; }) };
      }),
      warnings: scaled.warnings.map(function (w) { return w.text; })
    };
  }
  function ctxConv() { var st = S.db.settings; return { cupMl: st.cupMl, custom: S.db.conversions }; }

  var state = { recipeId: null, section: null, desired: null, mode: "written", lastFeast: null, lastShopping: null };

  function recipeById(id) { if (id && id.indexOf("feast-25#") === 0) return feastSectionRecipe(id.split("#")[1]); return S.get(id); }

  function unknownDish(text) {
    var m = text.match(/(?:prepare|make|cook|bake|banana|banani|banao|बनाना|बनानी|बनाओ|बनाउन|बनाउने)\s+(?:some\s+)?([a-zऀ-ॿ ]{3,40}?)\s+(?:for|ke liye|के लिए|को लागि|lagi)\b/i)
      || text.match(/^([a-zऀ-ॿ ]{3,30}?)\s+(?:for|ke liye|के लिए)\s+\d/i)
      || text.match(/(?:prepare|make|bake|cook)\s+(?:\d+\s+)?([a-z ]{3,30}?)(?:\s+for\b|$)/i);
    return m ? m[1].trim().replace(/^(the|some|a)\s+/i, "") : null;
  }

  /* ------------------------------------------------------------- offline */
  function offline(input) {
    var t = String(input || "").trim(), low = t.toLowerCase(), lang = detectLang(t), r = reply();
    var amounts = findAmounts(t), recs = findRecipes(t.replace(/\d+(?:\.\d+)?\s*(?:kg|g|gm|grams?|किलो|ग्राम)\s+(?:of\s+)?paneer/gi, " "));
    // numbers inside a recipe name ("Food for 25 Devotees") are not the target
    var tNoNames = t;
    recs.forEach(function (x) { tNoNames = tNoNames.replace(new RegExp(escRe(x.alias), "ig"), " "); if (!x.section) tNoNames = tNoNames.replace(new RegExp(escRe(x.recipe.name), "ig"), " "); });
    var target = findTarget(tNoNames);
    var namedDish = !recs.length ? unknownDish(t) : null;

    // 1. greetings / help
    if (!t || /^(hi|hello|hare krishna|haribol|namaste|help|हरे कृष्ण|नमस्ते|मदद|madad|jai)\b/i.test(low) && t.length < 40) {
      src(r, "app"); text(r, "Hare Krishna! " + lead("help", lang));
      r.suggestions = defaultSuggestions(); return r;
    }

    // 2. troubleshooting -> general guidance
    var tip = TIPS.filter(function (x) { return x.re.test(t); })[0];
    if (tip || /\b(why|kyon|kyun|problem|not becoming|nahi ban|nahi ho|kharab|what should i check)\b|क्यों|समस्या|किन/i.test(low) && !amounts.length && !target) {
      if (tip) {
        src(r, "general"); text(r, tip.title + " — things to check:");
        r.blocks.push({ type: "list", items: tip.tips });
        var rec = recs[0] && recs[0].recipe;
        if (rec && rec.note) { src(r, "book"); text(r, rec.name + " — note in your book: " + rec.note); }
        r.suggestions = ["Show " + (rec ? rec.name : "Balusahi") + " recipe", "Convert all measurements into grams"]; return r;
      }
    }

    // 3. unit conversion request
    if (/\bconvert\b|in grams|into grams|grams me|ग्राम में|ग्राममा|metric|in cups|into cups|cups me|कप में/i.test(low)) {
      var mode = /cup|कप/i.test(low) && !/gram|ग्राम/i.test(low) ? "cups" : "metric";
      var target2 = recs[0] ? recs[0].recipe : recipeById(state.recipeId);
      // plain "convert 2 cups maida to grams"
      if (amounts.length === 1 && /\bto\b|में|मा\b/.test(low)) {
        var a = amounts[0];
        var toU = /\bgram|ग्राम/i.test(low) ? "g" : /\bkg|किलो/i.test(low) ? "kg" : /\bml\b/i.test(low) ? "ml" : /litre|liter|लीटर/i.test(low) ? "l" : /\bcup|कप/i.test(low) ? "cup" : /tbsp|tablespoon/i.test(low) ? "tbsp" : /tsp|teaspoon/i.test(low) ? "tsp" : null;
        if (toU) {
          var c = E.convert(a.qty, a.unit, toU, a.name, ctxConv());
          src(r, c.error ? "missing" : "calc");
          text(r, c.error ? c.error : E.fmtNum(a.qty, 3) + " " + E.unitLabel(a.unit, a.qty) + " " + a.name + " = " + E.fmtAmount(c.value, c.value, toU) + (c.note ? " (using " + c.note + ")" : ""));
          return r;
        }
      }
      if (!target2) { src(r, "app"); text(r, "Which recipe should I convert? For example: \"Balusahi in grams\"."); r.suggestions = ["Balusahi in grams", "Upama in grams"]; return r; }
      var des = state.recipeId === target2.id && state.desired ? state.desired : target2.yield.qty;
      var sc = E.scaleRecipe(target2, des);
      state.recipeId = target2.id; state.desired = des; state.mode = mode;
      src(r, "book"); src(r, "calc");
      r.blocks.push(scaledBlock(target2, sc, mode));
      text(r, "Spoon and cup amounts are converted using, in order: your saved measurements, the recipe's own weight/volume pairs, then approximate reference values (marked ≈). Items without any weight information stay as written.");
      return r;
    }

    // 4. batches
    if (/\b(oven|ovens|tray|trays|capacity|holds?)\b|how many (oven )?batch|kitne (batch|round)|ओवन|कितने बैच/i.test(low)) {
      var nums = (E.normDigits(t).match(/\d+(?:\.\d+)?/g) || []).map(Number);
      var cap = E.normDigits(t).match(/(?:holds?|capacity|fits?|per (?:batch|tray|oven)|tray of|ek baar mein|एक बार में)\D{0,12}(\d+)/i) || E.normDigits(t).match(/(\d+)\s*(?:per|in one|in each|ek)\s*(?:batch|tray|oven|baar)/i);
      var ovens = E.normDigits(t).match(/(\d+)\s*(?:ovens?|kadhai|vessels?|burners?|ओवन)/i);
      var total = target ? target.qty : null;
      if (!total && nums.length) total = nums[0];
      if (total && cap) {
        var plan = E.batchPlan({ total: total, perBatch: +cap[1], units: ovens ? +ovens[1] : 1 });
        src(r, "calc");
        text(r, total + " needed, " + cap[1] + " per batch" + (ovens ? ", " + ovens[1] + " ovens/vessels at once" : "") + ":");
        r.blocks.push({ type: "list", items: [plan.batches + " batches (" + plan.fullBatches + " full" + (plan.remainder ? " + 1 of " + plan.remainder : "") + ")", plan.rounds + " round" + (plan.rounds > 1 ? "s" : "") + " of cooking"] });
        text(r, "Add preparation and baking times in Calculator → Batches for a timed schedule.");
        r.blocks.push({ type: "actions", items: [{ label: "Open batch calculator", act: "go", arg: "#/calc/batch" }] });
        return r;
      }
      src(r, "app"); text(r, "Tell me the total and how many fit in one batch, e.g. \"100 cupcakes, oven holds 24, 2 ovens\". Or use Calculator → Batches.");
      r.blocks.push({ type: "actions", items: [{ label: "Open batch calculator", act: "go", arg: "#/calc/batch" }] });
      r.suggestions = ["100 cupcakes, oven holds 24, 2 ovens"]; return r;
    }

    // 5. shopping list
    if (/shopping|grocery|kharid|खरीद|किनमेल|saman ki list|सामान की सूची|bazaar|bazar/i.test(low)) {
      var feasts = S.db.feasts || [];
      var named = feasts.filter(function (f) { return f.name && low.indexOf(f.name.toLowerCase().split(" ")[0]) >= 0; })[0];
      if (named) {
        var p = window.BhogaApp && window.BhogaApp.computeFeast ? window.BhogaApp.computeFeast(named) : null;
        if (p) { src(r, "calc"); text(r, "Shopping list for " + named.name + " (" + named.devotees + " devotees" + (named.bufferPct ? ", +" + named.bufferPct + "% extra" : "") + "):"); r.blocks.push(shoppingBlock(p.shopping)); state.lastShopping = p.shopping; return r; }
      }
      var askedName = (low.match(/for\s+(?:the\s+)?([a-z ]+?feast|[a-z ]+?menu)/) || [])[1];
      if (askedName) text(r, "There is no saved menu called \"" + askedName.trim() + "\" yet (Feast tab).");
      if (state.lastShopping) { src(r, "calc"); text(r, "Shopping list from our last calculation:"); r.blocks.push(shoppingBlock(state.lastShopping)); return r; }
      if (state.recipeId) {
        var lr = recipeById(state.recipeId), ls = E.scaleRecipe(lr, state.desired || lr.yield.qty);
        var agg = E.aggregate(flatEntries([{ recipe: lr, scaled: ls }]), ctxConv());
        src(r, "calc"); text(r, "Shopping list for " + lr.name + ":"); r.blocks.push(shoppingBlock(agg)); state.lastShopping = agg; return r;
      }
      src(r, "app"); text(r, (feasts.length ? "Saved feasts: " + feasts.map(function (f) { return f.name; }).join(", ") + ". Say e.g. \"shopping list for " + feasts[0].name + "\"." : "No saved feast menu yet. Create one in the Feast tab (for example \"Sunday Feast\"), or ask me to calculate a recipe first."));
      r.blocks.push({ type: "actions", items: [{ label: "Open Feast Planner", act: "go", arg: "#/feast" }] });
      return r;
    }

    // 6. "I have ..." / "what can I prepare"
    var haveWords = /\b(i have|i've got|have only|only have|i only|mere paas|mere pas|masanga|available)\b|मेरे पास|मसँग|उपलब्ध/i.test(low);
    var whatCan = /what can i|what could i|kya bana|kya ban|क्या बना|के बनाउन|which recipes|recipes (that|i can)|can i (make|prepare|cook)|how many/i.test(low);
    if (amounts.length && (haveWords || whatCan)) {
      src(r, "calc");
      if (recs.length) {
        var rr = recs[0].recipe, my = E.maxYield(rr, amounts, ctxConv());
        r.blocks.push(yieldBlock(rr, my)); state.recipeId = rr.id; return r;
      }
      var rows = [];
      S.list().forEach(function (x) {
        var m = E.maxYield(x, amounts, ctxConv());
        if (m.ok) rows.push({ r: x, m: m });
      });
      if (!rows.length) { text(r, "None of your saved recipes use " + amounts.map(function (a) { return a.name; }).join(", ") + " with a quantity I can calculate."); return r; }
      text(r, "With " + amounts.map(function (a) { return E.fmtNum(a.qty, 3) + " " + E.unitLabel(a.unit, a.qty) + " " + a.name; }).join(", ") + " you can make (other ingredients assumed available):");
      r.blocks.push({ type: "list", items: rows.map(function (x) { return x.r.name + ": " + yieldSentence(x.r, x.m); }) });
      if (amounts.length > 1) text(r, "The limiting ingredient is shown for each recipe.");
      return r;
    }
    if (whatCan && !recs.length) {
      var inv = S.db.inventory || [];
      if (!inv.length) { src(r, "app"); text(r, "Add what is in your kitchen in Lists → Inventory, or tell me amounts, e.g. \"I have 2 kg maida and 500 g ghee\"."); r.blocks.push({ type: "actions", items: [{ label: "Open inventory", act: "go", arg: "#/lists/inventory" }] }); return r; }
      var res = window.BhogaApp.whatCanICook();
      src(r, "calc"); text(r, "From your kitchen inventory:");
      r.blocks.push({ type: "list", items: res.slice(0, 8).map(function (x) { return x.recipe.name + " — " + (x.missing.length ? "missing: " + x.missing.slice(0, 4).join(", ") : "everything with a quantity is available") + (x.yieldText ? " · " + x.yieldText : ""); }) });
      return r;
    }

    // 7. feast planning with only a number of devotees
    var planWords = /\b(plan|coming|aa rahe|aane|menu|feast|festival|utsav|programme|program)\b|प्रसाद|प्रसादम्|आ रहे|आउँदै|भोज|योजना/i.test(low);
    if (target && target.unit === "devotees" && (planWords || /prasad/i.test(low)) && recs.length === 0) {
      var feast = S.get("feast-25"), fsc = E.scaleRecipe(feast, target.qty);
      state.recipeId = feast.id; state.desired = target.qty;
      src(r, "book"); text(r, "Your book has a full menu for 25 devotees (rice, dal, matar paneer, mix sabji, saag, bhetal, kheer). Scaled to " + target.qty + " devotees:");
      src(r, "calc"); r.blocks.push(scaledBlock(feast, fsc));
      var agg2 = E.aggregate(flatEntries([{ recipe: feast, scaled: fsc }]), ctxConv());
      state.lastShopping = agg2;
      text(r, "Tomato appears in three dishes — the combined shopping list adds them up.");
      r.blocks.push({ type: "actions", items: [{ label: "Show combined shopping list", act: "ask", arg: "shopping list" }, { label: "Plan a custom menu", act: "go", arg: "#/feast?devotees=" + target.qty }] });
      return r;
    }

    // 8. scale one or more recipes
    if (!target && recs.length && state.desired && /\b(same|also|bhi|भी|पनि)\b/i.test(low)) target = { qty: state.desired, unit: null };
    if (target && (recs.length || (state.recipeId && !namedDish))) {
      var list = recs.length ? recs.map(function (x) { return x.recipe; }) : [recipeById(state.recipeId)];
      var missingDish = [];
      if (recs.length > 0 && /,|\band\b|\baur\b|और|\+|\bर\b/i.test(low)) {
        // "dal, rice, sabji and halwa": report dishes I could not find
        var parts = low.replace(/\bfor\b.*$|के लिए.*$|ke liye.*$/i, "").split(/,|\band\b|\baur\b|और|र\b|\+/).map(function (s) { return s.replace(/^(calculate|the|total|ingredients|for|make|prepare|i want to|please)\s+/g, "").replace(/\b(calculate|the total ingredients for|ingredients for)\b/g, "").trim(); }).filter(Boolean);
        parts.forEach(function (p) {
          if (p.length > 2 && p.length < 25 && !findRecipes(p).length && !/\d/.test(p) && !/^(calculate|total|ingredients|i want|please)/.test(p)) missingDish.push(p);
        });
      }
      var results = [];
      list.forEach(function (rec) {
        var y = rec.yield, desired = target.qty;
        var note = "";
        if (target.unit && target.unit !== y.unit) {
          if (target.unit === "devotees" && (y.unit === "servings")) { /* same thing */ }
          else if (y.unit === "batches" || target.unit === "devotees") {
            note = rec.name + ": the book gives the yield as " + E.fmtNum(y.qty, 2) + " " + E.yieldName(y, y.qty) + ", not in " + target.unit + ". I can't convert " + target.unit + " to " + y.unit + " without knowing the portion size — set the yield in Edit, or use the Feast Planner (portion per devotee).";
          }
        }
        if (note) { results.push({ recipe: rec, note: note }); return; }
        results.push({ recipe: rec, scaled: E.scaleRecipe(rec, desired) });
      });
      state.recipeId = list[list.length - 1].id; state.desired = target.qty;
      var any = results.some(function (x) { return x.scaled; });
      src(r, "book"); if (any) src(r, "calc");
      if (any) text(r, lead("scaled", lang) + (lang === "en" ? " — scaled with factor = desired ÷ original:" : ":"));
      results.forEach(function (x) { if (x.scaled) r.blocks.push(scaledBlock(x.recipe, x.scaled, state.mode)); else r.blocks.push({ type: "warn", text: x.note }); });
      if (missingDish.length) { src(r, "missing"); text(r, "Not in your recipe book: " + missingDish.join(", ") + ". Add " + (missingDish.length > 1 ? "them" : "it") + " in Recipes → New recipe (with the yield) and I can include " + (missingDish.length > 1 ? "them" : "it") + "."); }
      var ok = results.filter(function (x) { return x.scaled; });
      if (ok.length > 1) {
        var agg3 = E.aggregate(flatEntries(ok), ctxConv());
        state.lastShopping = agg3;
        text(r, "Combined total of all ingredients:"); r.blocks.push(shoppingBlock(agg3));
      } else if (ok.length === 1) state.lastShopping = E.aggregate(flatEntries(ok), ctxConv());
      r.suggestions = ["Convert all measurements into grams", "Create a shopping list", "How many oven batches are required?"];
      return r;
    }
    if (target && !recs.length) {
      var dish = unknownDish(t);
      src(r, "missing");
      text(r, (dish ? "\"" + dish + "\" — " : "") + lead("notFound", lang) + " " + (dish ? "Add it in Recipes → New recipe with its original yield (e.g. 4 breads or 25 cupcakes) and I will scale it exactly. I will not guess quantities." : "Which recipe? For example: \"Samosa for 3 batches\"."));
      r.blocks.push({ type: "actions", items: [{ label: "New recipe", act: "go", arg: "#/edit/new" + (dish ? "?name=" + encodeURIComponent(dish) : "") }] });
      r.suggestions = S.list().slice(0, 3).map(function (x) { return x.name + " for " + (x.yield.unit === "devotees" ? 50 : x.yield.qty * 2) + " " + (x.yield.unit === "devotees" ? "devotees" : x.yield.unit); });
      return r;
    }

    // 9. show a recipe
    if (recs.length) {
      var one = recs[0].recipe;
      state.recipeId = one.id; state.desired = one.yield.qty;
      src(r, "book");
      r.blocks.push(scaledBlock(one, E.scaleRecipe(one, one.yield.qty)));
      if (one.missing) r.blocks.push({ type: "warn", text: "Not in the book: " + one.missing });
      if (!one.isSection) r.blocks.push({ type: "actions", items: [{ label: "Open recipe", act: "go", arg: "#/r/" + one.id }, { label: "Start cooking", act: "go", arg: "#/cook/" + one.id }] });
      r.suggestions = [one.name + " for " + (one.yield.qty * 3) + " " + one.yield.unit, "Convert all measurements into grams"];
      return r;
    }

    // 10. ingredient search: "recipes with paneer"
    var ingWord = Object.keys(knownIngredients()).filter(function (k) { return k.length > 2 && hasWord(low, k); })[0];
    if (ingWord) {
      var hits = E.searchRecipes(S.list(), ingWord);
      src(r, "book");
      text(r, hits.length ? "Recipes using " + ingWord + ": " : "No saved recipe uses " + ingWord + ".");
      if (hits.length) r.blocks.push({ type: "actions", items: hits.slice(0, 6).map(function (h) { return { label: h.name, act: "go", arg: "#/r/" + h.id }; }) });
      return r;
    }

    src(r, "app"); text(r, lead("help", lang));
    r.suggestions = defaultSuggestions();
    return r;
  }

  function flatEntries(list) {
    var entries = [];
    list.forEach(function (x) { x.scaled.groups.forEach(function (g) { g.items.forEach(function (s) { entries.push({ item: s, from: x.recipe.name }); }); }); });
    return entries;
  }
  function shoppingBlock(agg) {
    return { type: "shopping", items: agg.list.map(function (x) { return { name: x.name, amount: x.text, min: x.min, max: x.max, unit: x.unit, from: x.from }; }), loose: agg.unquantified.map(function (x) { return x.name; }) };
  }
  function yieldSentence(recipe, m) {
    var y = recipe.yield;
    var s = E.fmtNum(m.completeYield, 2) + " " + E.yieldName(y, m.completeYield);
    if (y.unit === "batches" && !y.confirmed) s += " (×" + E.fmtNum(m.factor, 2) + " of the book recipe)";
    return s + " — limited by " + m.limiting.name + (m.limiting.ranged ? " (lower end of the range)" : "");
  }
  function yieldBlock(recipe, m) {
    if (!m.ok) return { type: "warn", text: m.message };
    var items = m.rows.map(function (row) { return row.error ? row.name + ": " + row.error : row.name + ": you have " + E.fmtNum(row.have, 3) + " " + E.unitLabel(row.unit, row.have) + ", one book recipe needs " + E.fmtNum(row.needPerYield, 3) + " " + E.unitLabel(row.unit, row.needPerYield) + " → ×" + E.fmtNum(row.factor, 2); });
    if (m.unmatched.length) items.push("Not used in this recipe: " + m.unmatched.join(", "));
    return { type: "yield", title: recipe.name, headline: "You can make " + yieldSentence(recipe, m), items: items, note: "Ingredients you did not mention are assumed to be available." };
  }

  function defaultSuggestions() {
    return ["Food for 25 devotees for 150 devotees", "Samosa for 2 batches", "I have 2 kg maida. What can I prepare?", "Calculate dal, rice, sabji and halwa for 50 devotees", "Balusahi in grams", "My bread is not becoming soft. What should I check?"];
  }

  /* -------------------------------------------------------------- online */
  var TOOL_DEFS = [
    { name: "search_recipes", description: "Search the user's saved recipe book by dish name or ingredient.", parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
    { name: "get_recipe", description: "Get one saved recipe exactly as stored: yield, ingredients (as written), method, notes and what the book does not give.", parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
    { name: "scale_recipe", description: "Scale a saved recipe to a desired yield quantity (in the recipe's own yield unit). Returns calculated ingredient amounts and warnings.", parameters: { type: "object", properties: { id: { type: "string" }, desired_quantity: { type: "number" }, display: { type: "string", enum: ["written", "metric", "cups"] } }, required: ["id", "desired_quantity"] } },
    { name: "convert_units", description: "Convert a kitchen amount between units (g, kg, mg, ml, l, cup, tbsp, tsp, pcs). Weight<->volume needs the ingredient name.", parameters: { type: "object", properties: { value: { type: "number" }, from_unit: { type: "string" }, to_unit: { type: "string" }, ingredient: { type: "string" } }, required: ["value", "from_unit", "to_unit"] } },
    { name: "max_yield", description: "Given amounts of available ingredients, compute how much of a recipe can be made and which ingredient limits it.", parameters: { type: "object", properties: { id: { type: "string" }, available: { type: "array", items: { type: "object", properties: { name: { type: "string" }, qty: { type: "number" }, unit: { type: "string" } }, required: ["name", "qty", "unit"] } } }, required: ["id", "available"] } },
    { name: "plan_feast", description: "Scale several saved recipes for a number of devotees and combine all ingredients into one shopping list. For recipes whose yield is in batches give serves_per_yield; for pieces give per_devotee.", parameters: { type: "object", properties: { devotees: { type: "number" }, buffer_pct: { type: "number" }, items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, per_devotee: { type: "number" }, serves_per_yield: { type: "number" } }, required: ["id"] } } }, required: ["devotees", "items"] } },
    { name: "batch_plan", description: "Number of batches/rounds and a schedule for cooking in limited oven/vessel capacity.", parameters: { type: "object", properties: { total: { type: "number" }, per_batch: { type: "number" }, units: { type: "number" }, prep_min: { type: "number" }, cook_min: { type: "number" } }, required: ["total", "per_batch"] } },
    { name: "fraction", description: "Exact fraction arithmetic, e.g. '3/4 + 1/8' or '2½ × 3'.", parameters: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] } }
  ];

  function runTool(name, a) {
    a = a || {};
    var ctx = ctxConv();
    function brief(r) { return { id: r.id, name: r.name, category: r.category, yield: E.fmtNum(r.yield.qty, 3) + " " + E.yieldName(r.yield, r.yield.qty), yield_quantity: r.yield.qty, yield_unit: r.yield.unit, yield_confirmed_in_book: !!r.yield.confirmed }; }
    switch (name) {
      case "search_recipes": return { results: (a.query ? E.searchRecipes(S.list(), a.query) : S.list()).slice(0, 10).map(brief), all_recipe_ids: S.list().map(function (r) { return r.id; }) };
      case "get_recipe": {
        var r = recipeById(a.id); if (!r) return { error: "No recipe with id " + a.id };
        return { recipe: brief(r), ingredients: r.groups.map(function (g) { return { group: g.title, items: g.items.map(function (i) { return i.original; }) }; }), method: r.stepGroups, note: r.note, not_in_book: r.missing, offering_notes: r.offering || "" };
      }
      case "scale_recipe": {
        var rec = recipeById(a.id); if (!rec) return { error: "No recipe with id " + a.id };
        var sc = E.scaleRecipe(rec, a.desired_quantity);
        if (sc.factor == null) return { error: "Invalid quantity." };
        return { recipe: brief(rec), desired: a.desired_quantity, factor: sc.factor, groups: sc.groups.map(function (g) { return { group: g.title, items: g.items.map(function (s) { return { name: s.name, amount: E.displayIngredient(s, a.display || "written", ctx).text, optional: s.optional, note: s.note, warnings: s.warn }; }) }; }), warnings: sc.warnings.map(function (w) { return w.text; }) };
      }
      case "convert_units": {
        var fu = E.unitKey(a.from_unit), tu = E.unitKey(a.to_unit);
        if (!fu || !tu) return { error: "Unknown unit." };
        var c = E.convert(+a.value, fu, tu, a.ingredient, ctx);
        return c.error ? { error: c.error } : { result: E.fmtAmount(c.value, c.value, tu), value: c.value, basis: c.note || "exact" };
      }
      case "max_yield": {
        var r2 = recipeById(a.id); if (!r2) return { error: "No recipe with id " + a.id };
        var av = (a.available || []).map(function (x) { return { name: x.name, qty: +x.qty, unit: E.unitKey(x.unit) || x.unit }; });
        var m = E.maxYield(r2, av, ctx);
        return m.ok ? { complete_yield: m.completeYield, yield_unit: r2.yield.unit, factor: m.factor, limiting: m.limiting.name, rows: m.rows, unmatched: m.unmatched } : { error: m.message };
      }
      case "plan_feast": {
        var items = (a.items || []).map(function (x) { return { recipe: recipeById(x.id), perDevotee: x.per_devotee, servesPerYield: x.serves_per_yield }; }).filter(function (x) { return x.recipe; });
        var p = E.planFeast({ devotees: a.devotees, bufferPct: a.buffer_pct || 0, items: items }, ctx);
        state.lastShopping = p.shopping;
        return { dishes: p.results.map(function (x) { return x.error ? { recipe: x.recipe.name, error: x.error } : { recipe: x.recipe.name, target: E.fmtNum(x.target, 2) + " " + x.recipe.yield.unit, factor: x.scaled.factor }; }), combined_shopping_list: p.shopping.list.map(function (x) { return x.name + ": " + x.text; }), also_needed_without_quantity: p.shopping.unquantified.map(function (x) { return x.name; }) };
      }
      case "batch_plan": return E.batchPlan({ total: a.total, perBatch: a.per_batch, units: a.units || 1, prepMin: a.prep_min, cookMin: a.cook_min });
      case "fraction": try { return E.calcFraction(a.expression); } catch (e) { return { error: e.message }; }
    }
    return { error: "Unknown tool " + name };
  }

  function systemPrompt() {
    var dev = S.db.settings.devotional;
    return [
      "You are Bhoga AI Assistant inside the Bhoga Recipes app (recipes by Kamala Lochana Dasa) for devotees cooking bhoga to offer to Krishna, for homes and temple kitchens.",
      "Reply in the user's language (English, Hindi, Hinglish or Nepali). Be brief and practical.",
      "RULES:",
      "- For ANY number (scaling, conversion, yields, totals, batches, costs, fractions) call the tools. Never do arithmetic yourself.",
      "- Use search_recipes/get_recipe to read saved recipes. Never invent missing ingredient quantities; if the book has none, say so.",
      "- You cannot change saved recipes. Suggest the user edits them in the app.",
      "- Label your answer parts: '📖 From your recipe book', '🧮 Calculated', '💡 General suggestion (not from the book)'.",
      "- Cooking temperatures and times do not scale with quantity.",
      "- Food is vegetarian bhoga: no meat, fish or eggs" + (dev.noOnionGarlic ? ", no onion or garlic" : "") + ". Temple customs (e.g. Ekadashi rules) vary: present them as configurable practice, not authoritative religious rulings.",
      "Recipe ids: " + S.list().map(function (r) { return r.id + " (" + r.name + ")"; }).join(", ") + ". Sections of feast-25 can be used with ids like 'feast-25#Rice', 'feast-25#Arhar daal', 'feast-25#Mix sabji', 'feast-25#Kheer'."
    ].join("\n");
  }

  function http(url, headers, body) {
    var K = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Kitchen;
    if (K && K.httpRequest) return K.httpRequest({ url: url, method: "POST", headers: headers, body: JSON.stringify(body) }).then(function (res) { return { status: res.status, json: safeJson(res.text) }; });
    return fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body) }).then(function (res) { return res.text().then(function (t) { return { status: res.status, json: safeJson(t) }; }); });
  }
  function safeJson(t) { try { return JSON.parse(t); } catch (e) { return { raw: t }; } }
  function apiError(res) { var j = res.json || {}; var m = (j.error && (j.error.message || j.error)) || j.raw || ""; return new Error("Online AI error " + res.status + (m ? ": " + String(m).slice(0, 200) : "")); }

  async function online(history, input) {
    var cfg = S.db.settings.ai, calls = [];
    if (cfg.provider === "gemini") {
      if (!cfg.key) throw new Error("Add your Gemini API key in Settings → AI.");
      var model = cfg.model || "gemini-2.5-flash";
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
      var contents = history.map(function (h) { return { role: h.role === "user" ? "user" : "model", parts: [{ text: h.text }] }; });
      contents.push({ role: "user", parts: [{ text: input }] });
      for (var i = 0; i < 6; i++) {
        var res = await http(url, { "Content-Type": "application/json", "x-goog-api-key": cfg.key }, { systemInstruction: { parts: [{ text: systemPrompt() }] }, contents: contents, tools: [{ functionDeclarations: TOOL_DEFS }] });
        if (res.status !== 200) throw apiError(res);
        var cand = res.json.candidates && res.json.candidates[0];
        var parts = (cand && cand.content && cand.content.parts) || [];
        var fcs = parts.filter(function (p) { return p.functionCall; });
        if (!fcs.length) return { text: parts.map(function (p) { return p.text || ""; }).join("").trim(), calls: calls };
        contents.push({ role: "model", parts: parts });
        contents.push({ role: "user", parts: fcs.map(function (p) { var out = runTool(p.functionCall.name, p.functionCall.args); calls.push({ name: p.functionCall.name, args: p.functionCall.args, result: out }); return { functionResponse: { name: p.functionCall.name, response: { result: out } } }; }) });
      }
      throw new Error("The online AI made too many tool calls.");
    }
    if (cfg.provider === "openai" || cfg.provider === "custom") {
      var base = cfg.provider === "custom" ? String(cfg.endpoint || "").replace(/\/+$/, "") : "https://api.openai.com/v1";
      if (!/^https:\/\//.test(base)) throw new Error("The AI endpoint must start with https://");
      if (cfg.provider === "openai" && !cfg.key) throw new Error("Add your OpenAI API key in Settings → AI.");
      var headers = { "Content-Type": "application/json" };
      if (cfg.key) headers.Authorization = "Bearer " + cfg.key;
      var msgs = [{ role: "system", content: systemPrompt() }].concat(history.map(function (h) { return { role: h.role === "user" ? "user" : "assistant", content: h.text }; }));
      msgs.push({ role: "user", content: input });
      var tools = TOOL_DEFS.map(function (t) { return { type: "function", function: t }; });
      for (var j = 0; j < 6; j++) {
        var res2 = await http(base + "/chat/completions", headers, { model: cfg.model || "gpt-4.1-mini", messages: msgs, tools: tools });
        if (res2.status !== 200) throw apiError(res2);
        var msg = res2.json.choices && res2.json.choices[0] && res2.json.choices[0].message;
        if (!msg) throw new Error("Empty answer from the online AI.");
        if (!msg.tool_calls || !msg.tool_calls.length) return { text: (msg.content || "").trim(), calls: calls };
        msgs.push(msg);
        msg.tool_calls.forEach(function (tc) {
          var args = {}; try { args = JSON.parse(tc.function.arguments || "{}"); } catch (e) {}
          var out = runTool(tc.function.name, args);
          calls.push({ name: tc.function.name, args: args, result: out });
          msgs.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out) });
        });
      }
      throw new Error("The online AI made too many tool calls.");
    }
    throw new Error("Online AI is off.");
  }

  function onlineEnabled() { var c = S.db.settings.ai; return c.provider !== "off" && (c.key || c.provider === "custom"); }

  // Offline engine first when it clearly understood a calculation; online for free conversation.
  async function ask(input, history) {
    var off = offline(input);
    var understood = off.blocks.some(function (b) { return b.type === "ingredients" || b.type === "shopping" || b.type === "yield" || (b.type === "source" && (b.kind === "calc" || b.kind === "general")); });
    if (!onlineEnabled() || understood) { off.engine = "offline"; return off; }
    try {
      var on = await online(history || [], input);
      var r = reply(); r.engine = "online";
      r.blocks.push({ type: "online", text: on.text || "(no answer)", calls: on.calls });
      return r;
    } catch (e) {
      off.engine = "offline"; off.blocks.unshift({ type: "warn", text: (e && e.message ? e.message : String(e)) + " — answered with the offline engine instead." });
      return off;
    }
  }

  return { resetKnown: function () { KNOWN = null; }, ask: ask, offline: offline, runTool: runTool, detectLang: detectLang, findRecipes: findRecipes, findAmounts: findAmounts, findTarget: findTarget, state: state, defaultSuggestions: defaultSuggestions, onlineEnabled: onlineEnabled, TOOL_DEFS: TOOL_DEFS };
})(window.BhogaEngine, window.BhogaStore);
