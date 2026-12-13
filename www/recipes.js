// Recipe data taken from "Bhoga Recipe" by Kamala Lochana Dasa (January 2026).
// Text is copied as written in the book. Where the book gives no method or quantities, `missing` explains it.
window.RECIPES = [
  {
    id: "chilli-paneer", name: "Chilli Paneer", category: "Starters", emoji: "🧀",
    ingredients: ["Paneer", "Shimla (capsicum)", "Corn flour (with black pepper & salt)", "Tomato sauce", "Tomato paste", "Soya sauce", "Chilli sauce", "Green coriander", "Fine chopped ginger", "Green chilly"],
    steps: [
      "Coat paneer with corn flour.",
      "Fry coated paneer till golden brown.",
      "Heat pan, add oil, fine chopped ginger and green chilly. Add tomato paste (wait until oil separates), then soya sauce, tomato sauce and chilli sauce. Add capsicum and stir.",
      "Add warm water as per your desired thickness. Boil and make thick. Add paneer and coriander leaves."
    ],
    missing: "The book gives no quantities for this recipe."
  },
  {
    id: "samosa", name: "Samosa", category: "Snacks", emoji: "🥟",
    ingredients: ["Maida – 2 kg", "Ajwain – 12 g (2½ tsp)", "Salt – 30 g", "Ghee or oil – 250 ml", "Water – 700–800 ml (as needed)"],
    filling: {
      title: "Aloo masala filling",
      ingredients: ["Potatoes (aalu) – 2 kg", "Frozen matar – 250 g", "Peanuts (moongfali) – 150 g", "Oil (for cooking masala) – 150 ml", "Ginger (adrak) – 50 g", "Green chilli – 35 g", "Dhaniya seeds – 25 g", "Jeera – 12 g", "Haldi – 8 g", "Red chilli powder – 15 g", "Garam masala – 12 g", "Salt – 30 g", "Kasturi methi – 5 g", "Green dhaniya, ghee – as needed", "Optional: boiled chana – 200 g; panch phoron (5 foran) – 5 g"],
      steps: ["Add 5 foran to heated oil, then chilli, ginger, hing and momfali. Stir till momfali looks broken.", "Add green matar or chana, then haldi, jeera and dhaniya powder masala, and kasturi methi.", "Add mashed aalu. Add salt and black salt as needed. Finish with green dhaniya, garam masala and ghee."]
    },
    steps: [],
    missing: "The book gives the filling method only. Dough kneading, shaping and frying steps are not written in the book."
  },
  {
    id: "potato-chips", name: "Potato Chips", category: "Snacks", emoji: "🥔",
    ingredients: ["Potato – 2 kg (500 g chips, 10 packets of 50 g)", "Water to boil chips – 20 L (70–80°C)", "Citric acid – 20 g (4 tsp)", "Salt – 200 g", "Cold water – for dipping after hot water treatment"],
    steps: [
      "Wash and peel potatoes nicely.",
      "Cut into chip slices.",
      "Wash at least 4 times or until the starch is gone (foamy part of potato).",
      "Keep in hot water for 2 minutes.",
      "Immediately keep in cold water for 3 minutes and rinse.",
      "Keep chips on a dry cotton cloth and separate them for quick drying.",
      "Heat oil at 170°C.",
      "Add potato chips, wait until they become harder, and stir gently.",
      "Wait until crispy, then take them out with an oil strainer.",
      "Keep tissue paper in a pot and place the fried chips on it to remove excess oil."
    ],
    note: "Keep the chips in layers of paper overnight for grease-free chips. Next day, add spices and pack. Store in an airtight pot or plastic container."
  },
  {
    id: "besan-bhujri", name: "Besan Bhujri", category: "Snacks", emoji: "🍘",
    ingredients: ["Besan – 5 kg", "Salt – 125 g", "Turmeric – 60 g", "Red chilli powder – 50 g", "Ajwain powder – 60 g", "Oil – 600 ml", "Water – 2.5 L (add slowly)", "Boiled potato – 1 kg"],
    steps: [
      "Add dry ingredients and mix well.",
      "First mix with potatoes, then slowly add water to avoid a messy dough.",
      "After some time the besan dough becomes tight, so knead it into a slightly smoother dough.",
      "Fry at 140–150°C for about 2 minutes."
    ],
    table: {
      title: "Frying temperature and time for each dal or matar",
      rows: [["Chana daal", "160°C", "7 min (done when it floats in oil)"], ["Moong daal", "155°C", "5 min"], ["Green matar", "170°C", "6 min"], ["White matar", "170°C", "6 min"], ["Momfali", "120°C", "6 min (do not fry much; it becomes crispy later)"]]
    },
    note: "Important: add baking soda while soaking."
  },
  {
    id: "momfali-chakhna", name: "Momfali Chakhna", category: "Snacks", emoji: "🥜",
    ingredients: ["Peanuts (Moongfali) – 2–2.5 bowl", "Gram flour (besan) – 1 bowl","Salt – some", "Citric acid – ½ tsp", "Baking soda – ¼ tsp", "Tandoori colour – optional", "Water – 1 bowl/cup", "Oil – for frying", "Time – 7–8 minutes"],
    masala: ["Black pepper – 25–30 pieces", "Cloves – 10–12 pieces", "Cinnamon stick – 1 piece", "Cumin seeds – some", "Black salt – 1 tsp", "Kashmiri red chilli powder – 2 tsp", "Dried mango powder (amchur) – 1 tsp", "Rock salt (sendha namak) – some", "Chat masala – 1 tsp", "Coriander powder – 1 tsp"],
    steps: [],
    missing: "The book gives ingredients and frying time only. The mixing and frying method is not written in the book."
  },
  {
    id: "balusahi", name: "Balusahi", category: "Sweets", emoji: "🍩",
    ingredients: ["Maida – 3 kg", "Ghee – 750 g", "Curd – 900 g", "Baking powder – 3 tsp (15 g)", "Baking soda – 1 tsp (5 g)", "Salt – 3 tsp", "Water – as much as required"],
    syrup: ["Sugar – 2.5 kg", "Water – 1.2 L", "Cardamom – 10 pcs", "Lemon juice – 2 tsp"],
    steps: [
      "Dry mix maida, baking soda, baking powder and salt.",
      "Add ghee and mix well.",
      "Add curd slowly and just combine.",
      "Rest the dough for 30 minutes.",
      "Fry at 120–130°C."
    ],
    missing: "The book does not describe shaping, frying or making the syrup (cashni)."
  },
  {
    id: "tomato-soup", name: "Tomato Soup", category: "Soups", emoji: "🍅",
    ingredients: ["Carrot", "Coriander stems", "Roasted cumin powder", "Black pepper seeds or powder – 8 pcs", "Jaggery – 1 tsp", "Butter", "Oil", "Bay leaves", "Cloves – 3 pcs", "Ginger", "Salt", "Water – 3 cups", "Tomatoes (about 7)"],
    steps: [
      "Heat butter and oil in a pressure cooker.",
      "Add bay leaves and cloves (3) and sauté for a few seconds.",
      "Add black pepper and ginger, then sauté lightly.",
      "Add tomatoes and roughly cut carrots.",
      "Add coriander stems and 3 cups of water.",
      "Cook on low flame until about 4 whistles (or until the vegetables are soft).",
      "Strain the mixture to remove the tomato pulp and solids.",
      "Bring the strained soup to a boil on medium flame.",
      "Add salt, black pepper powder, roasted cumin powder and jaggery.",
      "Mix well and cook for a few minutes before serving."
    ]
  },
  {
    id: "upama", name: "Upama", category: "Breakfast", emoji: "🍚",
    ingredients: ["Suji (semolina) – 1 cup", "Water – 3 cups (ratio 1:3)", "Oil – 2 tbsp", "Ghee – 1 tbsp", "Mustard seeds (black) – 1 tsp", "Hing (asafoetida) – a pinch", "Curry leaves – a few", "Urad dal – 1 tsp", "Chana dal – 1 tsp", "Ginger – finely chopped", "Green chilli – chopped", "Carrot – finely chopped", "Beans – finely chopped", "Frozen peas – a handful", "Salt – to taste", "Lime juice – 1 tsp", "Optional: cashew nuts, raisins (munakka), coriander leaves"],
    steps: [
      "Heat a pan and dry roast the suji on medium flame for about 3 minutes until a light aroma appears. Keep aside.",
      "Heat oil in a pan, add black mustard seeds and let them crackle.",
      "Add hing and curry leaves, then urad dal and chana dal.",
      "Add ginger and green chilli and sauté until light golden brown.",
      "Add carrot, beans and frozen peas, then mix well.",
      "Add salt and pour in 3 cups of water. Bring to a boil.",
      "Slowly add the roasted suji while stirring continuously to avoid lumps.",
      "Cook, stirring, until the suji absorbs the water and becomes soft.",
      "Finish with lime juice and ghee and mix well.",
      "Garnish with cashews, raisins and coriander leaves before serving."
    ]
  },
  {
    id: "spring-roll", name: "Spring Roll", category: "Starters", emoji: "🌯",
    ingredients: ["Cabbage – finely chopped", "Carrot – finely chopped", "Beans – finely chopped", "Shimla mirch (capsicum) – finely chopped", "Green chilli – finely chopped", "Black pepper powder – ½ tsp", "Sweet corn (boiled) – optional", "Salt – to taste", "Oil – 1–2 tbsp", "Coriander leaves – chopped", "Paneer or cheese – optional", "Maida – 1 cup", "Corn flour – ½ cup", "Water – to make a thin batter (about 60:40 maida to corn flour)", "Maida paste – to seal the edges"],
    steps: [
      "Heat oil in a pan. Add ginger, then beans, carrot, cabbage and capsicum. Stir fry for 2–3 minutes.",
      "Add green chilli, salt and black pepper, and mix well.",
      "Add sweet corn if using.",
      "Cook on high flame for 2–3 minutes so the vegetables stay slightly crunchy.",
      "Turn off the heat and add chopped coriander leaves. Add grated paneer or cheese if desired.",
      "Sheets: mix maida and corn flour with water to make a thin batter.",
      "Heat a flat pan (tawa). Pour a small amount of batter and spread it like a thin roti or crêpe.",
      "Cook lightly from one side and remove.",
      "Place the filling on one side of the sheet, fold the sides and roll tightly.",
      "Seal the edge with a little maida paste.",
      "Fry in medium hot oil until golden and crispy. Serve hot with chilli sauce or ketchup."
    ]
  },
  {
    id: "feast-25", name: "Food for 25 Devotees", category: "Feast", emoji: "🍛",
    isFeast: true,
    ingredients: [],
    sections: [
      { title: "Rice", items: ["Rice – 4 kg"] },
      { title: "Arhar daal", items: ["Arhar daal – 1 kg"] },
      { title: "Matar paneer", items: ["Paneer – 1 kg", "Green matar – 3 kg", "Tomato – 2 kg"] },
      { title: "Mix sabji", items: ["Aalu – 2 kg", "Cauliflower – 2 kg", "Semi – 1 kg", "Shimla mirch – 500 g", "Tomato – 2 kg"] },
      { title: "Saag", items: ["Paalak – 4 mutha", "Chamsur – 4 mutha"] },
      { title: "Bhetal", items: ["Tomato – 5 kg", "Mula – 2 kg"] },
      { title: "Kheer", items: ["Milk – 5 L", "Sugar – 500 g", "Cardamom – 50 g"] },
      { title: "Other items", items: ["Dhaniya – 500 g", "Dalle khursani – 250 g", "Ghee – 500 g", "Paneer masala – 1 packet"] }
    ],
    steps: [],
    note: "Total tomato used: 9 kg.",
    missing: "The book gives quantities only. Cooking steps for each dish are not written in the book."
  },
  {
    id: "butter-bread", name: "Butter Bread", category: "Bakery", emoji: "🍞", addedIn: "2.0.1",
    ingredients: ["Maida – 1240 g", "Lukewarm water – 780 g (4 cups)", "Sugar – 80–90 g", "Salt – 10–15 g", "Milk powder – 10 g", "Yeast – 10 g", "Butter – as required", "Ghee – for brushing"],
    steps: [
      "Take 4 cups of lukewarm water.",
      "Add sugar and milk powder. Mix well.",
      "Add yeast and leave it for 15 minutes to activate.",
      "Add maida and salt.",
      "Mix and knead the dough properly.",
      "Add butter at the end and knead well.",
      "Cover the dough and allow it to rest for 1 hour.",
      "Divide the dough into 4 equal portions, shape them and place them in baking tins.",
      "Allow them to rest for another 30 minutes.",
      "Bake in a preheated OTG at 170°C for 30 minutes.",
      "After baking, brush ghee over the bread to keep it soft and give it a buttery taste."
    ],
    note: "Important: avoid adding concentrated salt directly to the yeast during activation."
  },
  {
    id: "carob-cupcakes", name: "Carob Cupcakes (Eggless)", category: "Bakery", emoji: "🧁", addedIn: "2.0.1",
    ingredients: ["Cake mix – 555 g", "Carob powder – 20 g", "Water – 2 cups", "Butter – 2 tablespoons", "Chocolate essence – a few drops", "Dry fruits – optional"],
    steps: [
      "Take 555 g of cake mix.",
      "Add 20 g of carob powder.",
      "Mix the dry ingredients properly.",
      "Add 2 cups of water.",
      "Add 2 tablespoons of butter.",
      "Add a few drops of chocolate essence.",
      "Add dry fruits if desired.",
      "Mix well to prepare a smooth batter.",
      "Fill each cupcake mould with approximately 45 g of batter.",
      "Preheat the OTG for 10 minutes.",
      "Bake at 175°C for 1 hour.",
      "Check whether the cupcakes are fully baked before removing them.",
      "Allow them to cool."
    ],
    note: "Total dry mix (cake mix + carob powder): 575 g. About 45 g of batter per cupcake. One batch gives 23–25 cupcakes; 25 is the oven capacity."
  }
];
