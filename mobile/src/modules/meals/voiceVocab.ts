/**
 * voiceVocab — contextual biasing strings for meal dictation.
 *
 * Passed to the recognizer as contextualStrings (Android
 * EXTRA_BIASING_STRINGS / iOS contextualStrings) so food names are heard as
 * the foods they are — "chapati" not "chupati", "paneer" not "pioneer".
 * This is the single biggest accuracy lever for meal descriptions after
 * using the Google engine itself.
 */
export const MEAL_CONTEXTUAL_STRINGS: string[] = [
  // Breads & rice
  'chapati', 'chapatis', 'roti', 'phulka', 'paratha', 'thepla', 'puri',
  'rice', 'brown rice', 'biryani', 'pulao', 'khichdi', 'dal khichdi',
  // South Indian
  'idli', 'dosa', 'masala dosa', 'uttapam', 'upma', 'poha', 'pongal',
  'sambar', 'rasam', 'curd rice', 'ven pongal',
  // Curries & mains
  'dal tadka', 'dal makhani', 'sambar', 'rasam', 'paneer butter masala',
  'paneer', 'aloo gobi', 'bhindi masala', 'baingan bharta', 'palak paneer',
  'methi', 'rajma', 'chole', 'chana masala', 'kadhi', 'tikka masala',
  'butter chicken', 'egg curry', 'chicken curry', 'fish curry', 'mutton curry',
  'prawn curry', 'soya chunks', 'tofu curry', 'mushroom masala',
  // Protein & dairy
  'whey protein', 'protein shake', 'protein powder', 'greek yogurt',
  'curd', 'raita', 'chaas', 'lassi', 'milk', 'cheese', 'butter', 'ghee',
  'boiled eggs', 'omelette', 'scrambled eggs', 'egg bhurji',
  'chicken breast', 'grilled chicken', 'fish fry', 'tuna',
  // Breakfast / quick
  'oats', 'oatmeal', 'porridge', 'bread toast', 'sandwich', 'peanut butter',
  'maggi', 'noodles', 'pasta', 'momos', 'spring rolls', 'soup', 'salad',
  'sprouts', 'sprouted moong', 'upma', 'poha', 'idli sambar',
  // Snacks & sweets
  'samosa', 'pakora', 'vada pav', 'bhel puri', 'pani puri', 'sev puri',
  'biscuits', 'cookies', 'chocolate', 'ice cream', 'gulab jamun', 'jalebi',
  'laddu', 'kheer', 'custard',
  // Fruits, nuts & seeds
  'banana', 'mango', 'papaya', 'guava', 'apple', 'orange', 'grapes',
  'watermelon', 'pineapple', 'avocado', 'pomegranate', 'chikoo',
  'almonds', 'cashews', 'walnuts', 'peanuts', 'raisins', 'dates',
  'pumpkin seeds', 'sesame seeds', 'flax seeds', 'chia seeds', 'sunflower seeds',
  // Drinks
  'chai', 'masala chai', 'filter coffee', 'coffee', 'green tea',
  'lemon water', 'coconut water', 'fruit juice', 'smoothie',
  // Portions people actually say
  'one bowl', 'two bowls', 'one cup', 'two cups', 'one plate',
  '200 grams', '250 grams', '100 grams', 'one scoop', 'two scoops',
  'two chapatis', 'three chapatis',
];
