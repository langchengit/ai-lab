// Weights per volume from the King Arthur Baking ingredient weight chart:
// https://www.kingarthurbaking.com/learn/ingredient-weight-chart
// Each row keeps the chart's own volume and gram figure; grams per ml are derived from it.

export const TSP = 4.92892
export const TBSP = 14.7868
export const CUP = 236.588

export type Weight = {
  label: string
  /** the chart row, e.g. "1 cup" */
  per: string
  ml: number
  g: number
  test: (name: string) => boolean
}

const has = (re: RegExp, not?: RegExp) => (n: string) => re.test(n) && !(not && not.test(n))

const row = (label: string, per: string, ml: number, g: number, test: (n: string) => boolean): Weight => ({ label, per, ml, g, test })

/** Order matters: the first row whose test passes is used, so specific names come before general ones. */
export const WEIGHTS: Weight[] = [
  row('Almond flour', '1 cup', CUP, 96, has(/almond (flour|meal)/)),
  row('Bread flour', '1 cup', CUP, 120, has(/bread flour/)),
  row('Whole wheat flour', '1 cup', CUP, 113, has(/whole[- ]wheat (pastry )?flour|wholemeal flour/, /pastry/)),
  row('All-purpose flour', '1 cup', CUP, 120, has(/all[- ]purpose flour|plain flour|^(sifted )?flour\b|^unbleached flour/)),
  row("Confectioners' sugar", '1 cup', CUP, 113, has(/confectioner|powdered sugar|icing sugar/)),
  row('Brown sugar, packed', '1 cup', CUP, 213, has(/brown sugar/)),
  row('Granulated sugar', '1 cup', CUP, 198, has(/\bsugar\b/, /coconut sugar|maple sugar|sugar[- ]free|turbinado|demerara|pearl|sanding/)),
  row('Cocoa, unsweetened', '1/2 cup', CUP / 2, 42, has(/cocoa/, /nibs|butter/)),
  row('Chocolate chips', '1 cup', CUP, 170, has(/chocolate chips|choc chips/, /mini/)),
  row('Peanut butter', '1/2 cup', CUP / 2, 135, has(/peanut butter/)),
  row('Buttermilk', '1 cup', CUP, 227, has(/buttermilk/)),
  row('Butter', '8 tbsp (1/2 cup)', CUP / 2, 113, has(/\bbutter\b/, /peanut|almond butter|cashew|apple butter|cocoa/)),
  row('Cream cheese', '1 cup', CUP, 227, has(/cream cheese/)),
  row('Sour cream', '1 cup', CUP, 227, has(/sour cream/)),
  row('Heavy cream', '1 cup', CUP, 227, has(/heavy cream|whipping cream|double cream/)),
  row('Yogurt', '1 cup', CUP, 227, has(/yogh?urt/)),
  row('Milk', '1 cup', CUP, 227, has(/(^|\s)milk\b/, /coconut milk|almond milk|oat milk|soy milk|condensed|evaporated|powder|dry milk/)),
  row('Water', '1 cup', CUP, 227, has(/\bwater\b/, /rose water|orange blossom|coconut water/)),
  row('Vegetable oil', '1 cup', CUP, 198, has(/vegetable oil|canola oil|sunflower oil|neutral oil|^oil\b/)),
  row('Honey', '1 tbsp', TBSP, 21, has(/\bhoney\b/)),
  row('Maple syrup', '1/2 cup', CUP / 2, 156, has(/maple syrup/)),
  row('Molasses', '1/4 cup', CUP / 4, 85, has(/molasses/)),
  row('Vanilla extract', '1 tbsp', TBSP, 14, has(/vanilla extract|^vanilla\b/)),
  row('Lemon juice', '2 tbsp', TBSP * 2, 28, has(/lemon juice/)),
  row('Salt, kosher (Diamond Crystal)', '1 tbsp', TBSP, 8, has(/kosher salt|salt,? kosher|diamond crystal/)),
  row('Salt, table', '1 tbsp', TBSP, 18, has(/\bsalt\b/, /kosher|flaky|flake|sea salt|garlic salt|celery salt|maldon/)),
  row('Baking powder', '1 tsp', TSP, 4, has(/baking powder/)),
  row('Baking soda', '1/2 tsp', TSP / 2, 3, has(/baking soda|bicarbonate of soda|bicarb/)),
  row('Yeast, instant or active dry', '2 1/4 tsp', TSP * 2.25, 7, has(/\byeast\b/, /fresh yeast|cake yeast|nutritional/)),
  row('Cornstarch', '1/4 cup', CUP / 4, 28, has(/corn ?starch|cornflour/)),
  row('Cornmeal', '1 cup', CUP, 138, has(/cornmeal|corn meal/)),
  row('Rolled oats', '1 cup', CUP, 89, has(/rolled oats|old[- ]fashioned oats|^oats\b/)),
  row('Rice, long grain, uncooked', '1/2 cup', CUP / 2, 99, has(/\brice\b/, /flour|cooked|vinegar|wine|paper|krispies|cereal|wild/)),
  row('Walnuts, chopped', '1/2 cup', CUP / 2, 57, has(/walnuts?/)),
  row('Pecans, diced', '1/2 cup', CUP / 2, 57, has(/pecans?/)),
  row('Almonds, sliced', '1/2 cup', CUP / 2, 43, has(/(sliced|flaked) almonds/)),
  row('Raisins', '1 cup', CUP, 149, has(/raisins/)),
  row('Coconut, sweetened shredded', '1 cup', CUP, 85, has(/(shredded|flaked|desiccated) coconut|^coconut\b/, /milk|oil|cream|sugar|water/)),
]

/** One large egg, from the same chart. */
export const EGG_G = 50

export function findWeight(name: string): Weight | undefined {
  const n = name.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/^\s*(of\s+)/, '').replace(/[,;].*$/, '').replace(/\s+/g, ' ').trim()
  let clean = n
  const lead = /^(packed|lightly packed|firmly packed|light|dark|unsalted|salted|cold|softened|melted|whole|fine|finely|large|chopped|sifted|warm|lukewarm|cool|room temperature|fresh|freshly squeezed|pure|instant|active dry|old-fashioned|granulated|white|caster|superfine|plain|natural)\s+/
  while (lead.test(clean)) clean = clean.replace(lead, '')
  return WEIGHTS.find((w) => w.test(n) || w.test(clean))
}
