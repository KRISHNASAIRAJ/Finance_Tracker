/**
 * dailyContent — deterministic daily quote, stress-release technique, and
 * productivity principles. Index = day-of-year % length, so every device
 * shows the same content on the same day. Pure module — shared with web.
 */

/** Deterministic day-of-year for IST (works from any runtime timezone). */
export function dayOfYearIST(d: Date = new Date()): number {
  // UTC ms of the moment, shifted to IST wall time; day key via UTC math only.
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
  const istDay = new Date(istMs); // interpreted in UTC = IST wall clock
  const startOfIstYear = Date.UTC(istDay.getUTCFullYear(), 0, 1);
  const today = Date.UTC(istDay.getUTCFullYear(), istDay.getUTCMonth(), istDay.getUTCDate());
  return Math.floor((today - startOfIstYear) / 86400000) + 1;
}

export interface DailyQuote {
  text: string;
  source: string;
}

export const QUOTES: DailyQuote[] = [
  { text: 'Your biggest superpower is your ability to be in a good mood.', source: 'You' },
  { text: 'Sacrifice is the key to success for your goals.', source: 'You' },
  { text: 'Take your goal as a personal mission.', source: 'You' },
  { text: 'Think of yourself as a stock — nobody is coming to solve your problems, so increase your growth rate.', source: 'You' },
  { text: 'You are like an app. If you have bugs, fix them and resolve.', source: 'You' },
  { text: 'You are capable of learning things faster. Be extraordinary at adapting.', source: 'You' },
  { text: 'Protect and direct your energy — it is your real currency.', source: 'You' },
  { text: 'If you want to connect with someone, let your light blend, not blind.', source: 'You' },
  { text: 'The best age to learn any topic is now — in days and weeks.', source: 'You' },
  { text: 'Surround yourself with people who are growing.', source: 'You' },
  { text: 'Understand things, have an opinion, then build — which needs sacrifice.', source: 'You' },
  { text: 'Sit and speak with yourself for 10–30 minutes daily.', source: 'You' },
  { text: 'Consistency compounds. Small daily wins beat rare big bursts.', source: 'Meridian' },
  { text: 'Discipline is choosing what you want most over what you want now.', source: 'Meridian' },
  { text: 'Steeple your hands, boost your confidence, and project calm authority.', source: 'You' },
  { text: 'Balance consistent income with inconsistent opportunities — that is where growth begins.', source: 'You' },
];

export function quoteForDate(d: Date = new Date()): DailyQuote {
  return QUOTES[dayOfYearIST(d) % QUOTES.length];
}

export interface StressTechnique {
  name: string;
  emoji: string;
  steps: string;
}

export const STRESS_TECHNIQUES: StressTechnique[] = [
  {
    name: 'Left-nostril breathing',
    emoji: '🫁',
    steps: 'Close your right nostril with your thumb. Inhale and exhale slowly through the left nostril 5 times.',
  },
  {
    name: 'Belly breathing',
    emoji: '🧘',
    steps: 'Place one hand on your stomach. Breathe deeply into your belly 5 times, feeling the hand rise and fall.',
  },
];

export function stressTechniquesForDate(d: Date = new Date()): StressTechnique[] {
  // Rotate the pair shown first by day so both get equal screen time.
  const idx = dayOfYearIST(d) % STRESS_TECHNIQUES.length;
  return [STRESS_TECHNIQUES[idx], STRESS_TECHNIQUES[(idx + 1) % STRESS_TECHNIQUES.length]];
}

export interface Principle {
  title: string;
  body: string;
}

/** Growth / productivity principles shown on Home. */
export const PRINCIPLES: Principle[] = [
  {
    title: 'Productivity & efficiency',
    body: 'Productivity and efficiency are important for growth. Do it yourself — stop waiting on others to solve your problems.',
  },
  {
    title: 'No shortcuts to wealth',
    body: 'Become more ambitious. Do not look for shortcuts to build wealth. Do not hunt lotteries — everyone is hunting those.',
  },
  {
    title: 'Build with sacrifice',
    body: 'Understand things, form your own opinion, then build. Building anything real needs sacrifice — sacrifice is the key to your goals.',
  },
  {
    title: 'Personal mission',
    body: 'Take your goal as a personal mission. The best age to learn anything is now, in days and weeks — not someday.',
  },
  {
    title: 'Grow like a stock',
    body: 'Think of yourself as a stock. Nobody is coming to solve your problem, so raise your growth rate. Surround yourself with people who are growing.',
  },
  {
    title: 'Ship, fix, adapt',
    body: 'You are like an app: if you have bugs, fix and resolve them. You can learn things faster than you think — be extraordinary at adapting.',
  },
];

/**
 * Daily Manifestation & Imagination — the user's two motivation practices.
 *
 * Shown on Home under Today's Quote; rotate deterministically by day-of-year
 * so a fresh pair appears every day with no notifications/reminders added.
 * Manifestations are present-tense "I am" statements; Imaginations are
 * short visualization prompts to picture for a few seconds.
 */
export const MANIFESTATIONS: string[] = [
  'I am becoming the person my goals need — one focused day at a time.',
  'I build wealth with patience, skill and consistency. No shortcuts.',
  'My discipline compounds. Small daily wins are adding up.',
  'I am capable of learning anything I truly commit to.',
  'I protect my energy and spend it only on what grows me.',
  'I take my goals as a personal mission, and I finish what I start.',
  'Every day I raise my growth rate a little — like a good stock.',
  'I am surrounded by people who are growing, and I grow with them.',
  'I fix my bugs daily. Problems are just versions waiting to ship.',
  'I am calm, confident and clear-headed under pressure.',
  'My habits are quietly building the life I want.',
  'I turn consistency into freedom — slowly, then suddenly.',
  'I am worthy of the goals I set, because I do the work.',
  'Today I choose progress over comfort, again.',
];

export const IMAGINATIONS: string[] = [
  'Imagine waking up a year from now, looking back at today and thanking yourself for not quitting.',
  'Imagine your money working quietly in the background while your skills keep compounding.',
  'Imagine explaining your system to someone younger — simple, calm, repeatable.',
  'Imagine the version of you who already solved this. What would they do in the next hour?',
  'Imagine opening your portfolio and seeing years of patience turned into steady growth.',
  'Imagine a calm morning: plan set, phone away, first deep-work hour done before the world wakes.',
  'Imagine your future energy — focus protected, habits automatic, goals on track.',
  'Imagine telling your story: sacrificed distractions, built skills, kept promises to yourself.',
  'Imagine handling a hard day with a steady mind — breathe, fix the bug, ship the next version.',
  'Imagine the compounding curve bending upward because you refused to interrupt it.',
  'Imagine the people you admire nodding at your consistency — then keep going anyway.',
  'Imagine your goal already achieved, and how your today-self would act to deserve it.',
  'Imagine learning so fast that last month\'s hard topic feels obvious now.',
];

export function manifestationForDate(d: Date = new Date()): string {
  return MANIFESTATIONS[dayOfYearIST(d) % MANIFESTATIONS.length];
}

export function imaginationForDate(d: Date = new Date()): string {
  // Offset stride so the manifestation/imagination pairing keeps changing.
  const idx = (dayOfYearIST(d) * 5 + 3) % IMAGINATIONS.length;
  return IMAGINATIONS[idx];
}
