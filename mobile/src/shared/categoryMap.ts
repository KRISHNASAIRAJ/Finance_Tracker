/**
 * categoryMap — Expense category definitions with icons, colors, and labels for the finance module.
 *
 * The glyphs are the flat, solid MaterialCommunityIcons set — the same
 * minimal filled style OxygenOS uses — so every glyph is one colour.
 */
export interface Category {
  name: string;
  icon: string;
  color: string;
}

export const EXPENSE_CATEGORIES: Category[] = [
  { name: "Food & Dining",       icon: "silverware-fork-knife",       color: "#ffb2b9" },
  { name: "Grocery",             icon: "basket",                      color: "#5ee6ff" },
  { name: "Fuel",                icon: "gas-station",                 color: "#ea6479" },
  { name: "Vehicle Maintenance", icon: "car-wrench",                  color: "#59d6c7" },
  { name: "Travel",              icon: "airplane",                    color: "#d0bcff" },
  { name: "Shopping",            icon: "shopping",                    color: "#ffdadc" },
  { name: "Bills & Recharge",    icon: "lightning-bolt",              color: "#00cbe6" },
  { name: "Rent",                icon: "home",                        color: "#38bdf8" },
  { name: "EMI",                 icon: "repeat",                      color: "#a78bfa" },
  { name: "Entertainment",       icon: "movie",                       color: "#f472b6" },
  { name: "OTT",                 icon: "television",                  color: "#e879f9" },
  { name: "Youtube Premium",     icon: "youtube",                     color: "#ef4444" },
  { name: "Education",           icon: "school",                      color: "#22d3ee" },
  { name: "Medical",             icon: "medical-bag",                 color: "#ffb2b9" },
  { name: "Health & Wellness",   icon: "dumbbell",                    color: "#5ee6ff" },
  { name: "Insurance",           icon: "shield-check",                color: "#d0bcff" },
  { name: "SIP",                 icon: "trending-up",                 color: "#00cbe6" },
  { name: "Equity Investment",   icon: "chart-bar",                   color: "#ea6479" },
  { name: "Card Annual Charges", icon: "credit-card",                 color: "#ffdadc" },
  { name: "Interest",            icon: "calculator",                  color: "#ffb2b9" },
  { name: "Family",              icon: "heart",                       color: "#ea6479" },
  { name: "Friends",             icon: "account-group",               color: "#5ee6ff" },
  { name: "Cash Withdrawal",     icon: "cash-multiple",               color: "#d0bcff" },
  { name: "Wallet Loads",        icon: "wallet",                      color: "#00cbe6" },
  { name: "Professional Service",icon: "briefcase",                   color: "#ffdadc" },
  { name: "Others",              icon: "dots-horizontal",             color: "#a78bfa" },
];

export const INCOME_CATEGORIES: Category[] = [
  { name: "Salary", icon: "account-cash", color: "#5ee6ff" },
  { name: "Freelance", icon: "briefcase", color: "#ffb2b9" },
  { name: "Investment", icon: "trending-up", color: "#00cbe6" },
  { name: "Others", icon: "dots-horizontal", color: "#d0bcff" },
];

/**
 * Rank categories by how often the user actually uses them.
 *
 * Counts transactions per category (case-insensitive) for the given kind:
 * expense ranking counts every non-income transaction (expenses, fuel,
 * vehicle service, fixed expenses…), income ranking counts income only.
 * Most-used first; ties keep the canonical list order (stable). Categories
 * with no usage keep their relative order at the end, and unknown/custom
 * category names in history simply never match a canonical entry.
 */
export function rankCategoriesByUsage<T extends Category>(
  categories: T[],
  transactions: ReadonlyArray<{ category?: string | null; type?: string }>,
  kind: 'expense' | 'income',
): T[] {
  const counts = new Map<string, number>();
  for (const tx of transactions || []) {
    if (!tx?.category) continue;
    if (kind === 'income' && tx.type !== 'income') continue;
    if (kind === 'expense' && tx.type === 'income') continue;
    const key = tx.category.toLowerCase().trim();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return categories
    .map((cat, index) => ({ cat, index, count: counts.get(cat.name.toLowerCase()) ?? 0 }))
    .sort((a, b) => (b.count - a.count) || (a.index - b.index))
    .map(({ cat }) => cat);
}

export function getCategoryIcon(category: string): string {
  const name = category.toLowerCase().trim();
  const found =
    EXPENSE_CATEGORIES.find((c) => c.name.toLowerCase() === name) ??
    INCOME_CATEGORIES.find((c) => c.name.toLowerCase() === name);
  return found ? found.icon : "dots-horizontal";
}

const PALETTE = [
  '#9BA5FF', '#B8BFFF', '#7C89E8', '#6B7ADD', '#5A6BD1',
  '#59D6C7', '#7DE0D5', '#3EC2B3', '#2DAEA0', '#1C9A8E',
  '#FF887D', '#FFA69D', '#FF6B5E', '#E87065', '#D1584E',
  '#E2A45C', '#ECB87A', '#D4903E', '#E8C590', '#F0D4A8',
  '#BCE85D', '#CCF07A', '#A8D440', '#94C028', '#80A814',
];

function hashString(s: string): number {
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function getCategoryColor(category: string, isIncome?: boolean): string {
  const name = category.toLowerCase().trim();
  const list = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const found = list.find((c) => c.name.toLowerCase() === name);
  if (found) return found.color;
  // Handle "Other" → "Others" alias
  if (!isIncome && name === 'other') {
    const others = list.find((c) => c.name.toLowerCase() === 'others');
    if (others) return others.color;
  }
  // Hash-based fallback for unknown categories
  return PALETTE[hashString(name) % PALETTE.length];
}

const INCOME_RULES: Array<[string[], string]> = [
  [["salary", "paycheck"], "Salary"],
  [["freelance", "project", "consulting"], "Freelance"],
];

const EXPENSE_RULES: Array<[string[], string]> = [
  [["instamart", "zepto", "blinkit", "bigbasket", "amazonnow", "grocery", "kirana", "vegetables", "market"], "Grocery"],
  [["swiggy", "zomato", "restaurant", "food", "pizza", "burger", "cafe", "tiffin", "lunch", "dinner", "breakfast", "dosa", "biryani", "idly", "chapati", "rice", "kachori", "samosa", "puri", "paratha", "starbucks", "coffee", "tea", "ccd", "costa", "chaayos", "chai"], "Food & Dining"],
  [["petrol", "fuel", "diesel", "hp", "bpcl", "ioc"], "Fuel"],
  [["service", "oil change", "engine oil", "spare", "puncture", "chain lube", "brake", "tyre", "battery", "puc"], "Vehicle Maintenance"],
  [["rent", "pg", "apartment", "flat"], "Rent"],
  [["amazon", "flipkart", "myntra", "shopping", "mall", "fashion"], "Shopping"],
  [["sip", "mutual fund", "mf"], "SIP"],
  [["equity", "stock", "share", "zerodha", "kite", "nse", "bse"], "Equity Investment"],
  [["netflix", "prime", "hotstar", "zee5", "sonyliv", "jio cinema", "ott"], "OTT"],
  [["youtube"], "Youtube Premium"],
  [["electricity", "mobile", "broadband", "recharge", "bill", "postpaid"], "Bills & Recharge"],
  [["emi", "loan"], "EMI"],
  [["doctor", "hospital", "medicine", "pharmacy", "clinic"], "Medical"],
  [["gym", "health", "wellness", "yoga"], "Health & Wellness"],
  [["insurance", "lic", "policy"], "Insurance"],
  [["travel", "flight", "train", "bus", "irctc", "rapido", "ola", "uber", "metro"], "Travel"],
  [["movie", "bookmyshow", "pvr", "inox", "entertainment"], "Entertainment"],
  // Special two-part rule (card + annual/fee/charge), kept in the original
  // precedence position between Entertainment and Education.
  [["card"], "Card Annual Charges"],
  [["education", "course", "udemy", "book", "school", "college"], "Education"],
  [["atm", "withdraw", "cash"], "Cash Withdrawal"],
  [["paytm", "phonepe", "gpay", "wallet", "payzapp", "pazapp"], "Wallet Loads"],
  [["cleaning", "plumbing", "electrician", "repair"], "Professional Service"],
];

export function autoDetectCategory(text: string, type: "expense" | "income"): string {
  const n = text.toLowerCase().trim();
  if (!n) return "Others";

  const rules = type === "income" ? INCOME_RULES : EXPENSE_RULES;
  for (const [keywords, category] of rules) {
    if (category === "Card Annual Charges") {
      if (n.includes("card") && (n.includes("annual") || n.includes("fee") || n.includes("charge"))) return category;
      continue;
    }
    if (keywords.some((k) => n.includes(k))) return category;
  }
  return "Others";
}
