import { useEffect, useMemo, useState } from 'react'
import { Check, Flame, HeartPulse } from 'lucide-react'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { PageHeader, EmptyState } from '../../components/ui/Shared'
import { cn } from '../../lib/utils'

/**
 * OccipitalCarePage — web mirror of the mobile Occipital Care screen.
 * Exercises + guide are the same educational content; the daily checklist
 * and pain log persist in this browser's localStorage (the phone keeps its
 * own copy on-device — mobile data for this module is local-only by design).
 */

interface Exercise {
  title: string
  subtitle: string
  dose: string
  steps: string[]
  caution: string
}

const EXERCISES: Exercise[] = [
  {
    title: 'Warm compress',
    subtitle: 'Relax the tight neck muscles around the nerve',
    dose: '15–20 min, morning & evening',
    steps: [
      'Apply a warm (not hot) compress or heating pad to the back of the neck.',
      'Keep the neck in a neutral, comfortable position while it warms.',
      'Use a cold pack instead if that feels better on the day.',
    ],
    caution: 'Warm, not scalding. Stop if the skin becomes red or irritated.',
  },
  {
    title: 'Chin tucks',
    subtitle: 'Strengthen the deep neck stabilisers, decompress the nerve root',
    dose: '10 reps · hold 5 sec',
    steps: [
      'Sit or stand tall, shoulders relaxed, looking straight ahead.',
      'Gently slide your chin straight back, making a “double chin”.',
      'Hold for 5 seconds, then release slowly. No upward nodding.',
    ],
    caution: 'Stop if it causes sharp pain or dizziness. Movement should be small and pain-free.',
  },
  {
    title: 'Gentle neck tilt',
    subtitle: 'Ease upper-neck and scalp tension',
    dose: '5 reps each side · hold 10 sec',
    steps: [
      'Sit upright with both feet on the floor.',
      'Slowly tilt one ear toward the same shoulder until you feel a gentle stretch.',
      'Hold 10 seconds, return to center, repeat on the other side.',
    ],
    caution: 'Never force the stretch. Ease off if you feel pinching or sharp pain.',
  },
  {
    title: 'Slow neck turn',
    subtitle: 'Maintain pain-free range of motion',
    dose: '5 reps each side · slow',
    steps: [
      'Turn your head slowly as far as is comfortable, keeping shoulders down.',
      'Pause briefly at each end, then return through center.',
      'Keep the movement smooth — no jerking or bouncing.',
    ],
    caution: 'Stay inside the pain-free range. Stop if turning provokes symptoms.',
  },
  {
    title: 'Shoulder blade squeezes',
    subtitle: 'Undo the forward-hunched posture that pinches the nerve',
    dose: '10 reps · hold 5 sec',
    steps: [
      'Sit or stand tall with arms relaxed.',
      'Squeeze your shoulder blades together as if holding a pencil between them.',
      'Hold 5 seconds, release slowly, repeat.',
    ],
    caution: 'Keep the squeeze gentle. Avoid shrugging your shoulders up to your ears.',
  },
  {
    title: 'Slow breathing',
    subtitle: 'Lower stress-driven muscle tension',
    dose: '2 min',
    steps: [
      'Inhale slowly through your nose for a count of 4.',
      'Exhale slowly for a count of 6, letting your shoulders drop.',
      'Repeat for about two minutes, keeping the breath effortless.',
    ],
    caution: 'Breathe comfortably — never strain or hold your breath.',
  },
]

interface CareHabit {
  key: string
  label: string
  group: 'Movement' | 'Posture' | 'Lifestyle' | 'Treatment'
}

const HABITS: CareHabit[] = [
  { key: 'heat', label: 'Warm compress on neck', group: 'Movement' },
  { key: 'chin_tucks', label: 'Chin tucks × 10', group: 'Movement' },
  { key: 'neck_tilt', label: 'Gentle neck tilts', group: 'Movement' },
  { key: 'neck_turn', label: 'Slow neck turns', group: 'Movement' },
  { key: 'shoulder_squeeze', label: 'Shoulder blade squeezes', group: 'Movement' },
  { key: 'breathe', label: '2 min slow breathing', group: 'Movement' },
  { key: 'walk_yoga', label: '20–30 min walk or yoga', group: 'Movement' },
  { key: 'screen_eye_level', label: 'Screen at eye level (no tech neck)', group: 'Posture' },
  { key: 'break_45', label: 'Stand & move every 30–45 min', group: 'Posture' },
  { key: 'no_phone_shoulder', label: 'No phone between ear and shoulder', group: 'Posture' },
  { key: 'water', label: 'Drink water regularly', group: 'Lifestyle' },
  { key: 'regular_meals', label: 'Regular meals (no skipping)', group: 'Lifestyle' },
  { key: 'sleep_pillow', label: 'Supportive pillow, consistent sleep', group: 'Lifestyle' },
  { key: 'food_diary', label: 'Log food & headache triggers', group: 'Lifestyle' },
  { key: 'meds_time', label: 'Pregabalin on time (do not stop abruptly)', group: 'Treatment' },
]

const GROUPS: CareHabit['group'][] = ['Movement', 'Posture', 'Lifestyle', 'Treatment']

interface CareDay {
  day: string
  done: string[]
  pain: number | null
}

const STORAGE_KEY = 'meridian-occipital-care-v1'

function todayKeyIST(): string {
  const ist = new Date(Date.now() + 5.5 * 3600000)
  return ist.toISOString().slice(0, 10)
}

function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function loadDays(): Record<string, CareDay> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, CareDay>) : {}
  } catch {
    return {}
  }
}

export function OccipitalCarePage() {
  const today = todayKeyIST()
  const [days, setDays] = useState<Record<string, CareDay>>(loadDays)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(days))
    } catch (e) {
      /* storage full/blocked — checklist stays in-memory for the session */
      if (import.meta.env.DEV) console.warn('[OccipitalCare] could not persist checklist', e)
    }
  }, [days])

  const todayData: CareDay = days[today] ?? { day: today, done: [], pain: null }

  const streak = useMemo(() => {
    let count = 0
    let cursor = today
    // A day counts when at least half the habits are done.
    const qualifies = (d?: CareDay) => !!d && d.done.length >= Math.ceil(HABITS.length / 2)
    if (!qualifies(days[cursor])) cursor = shiftDay(cursor, -1)
    while (qualifies(days[cursor])) {
      count += 1
      cursor = shiftDay(cursor, -1)
    }
    return count
  }, [days, today])

  const toggle = (key: string) => {
    setDays((prev) => {
      const current = prev[today] ?? { day: today, done: [], pain: null }
      const done = current.done.includes(key)
        ? current.done.filter((k) => k !== key)
        : [...current.done, key]
      return { ...prev, [today]: { ...current, done } }
    })
  }

  const setPain = (pain: number | null) => {
    setDays((prev) => {
      const current = prev[today] ?? { day: today, done: [], pain: null }
      return { ...prev, [today]: { ...current, pain } }
    })
  }

  const pct = Math.round((todayData.done.length / HABITS.length) * 100)

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Health"
        title="Occipital care"
        subtitle="Daily exercises and habits for occipital neuralgia — educational only, not medical advice"
        action={
          <div className="flex items-center gap-2">
            {streak > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFB547]/15 px-3 py-1.5 text-xs font-semibold text-[#FFB547]">
                <Flame className="h-3.5 w-3.5" /> {streak}-day streak
              </span>
            )}
            <button
              onClick={() => setShowGuide((v) => !v)}
              className="rounded-full border border-line-soft bg-card px-3.5 py-1.5 text-xs font-medium text-[#8E8E96] transition-colors hover:text-[#F2F2F4]"
            >
              {showGuide ? 'Hide guide' : 'Care guide'}
            </button>
          </div>
        }
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="app-label">Today's care checklist</p>
            <p className="mt-1.5 text-2xl font-medium text-[#F2F2F4] tnum">
              {todayData.done.length} of {HABITS.length} · {pct}%
            </p>
          </div>
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-[#FF4D66]" />
            <span className="text-xs text-[#8E8E96]">Pain today</span>
            {[0, 2, 4, 6, 8, 10].map((v) => (
              <button
                key={v}
                onClick={() => setPain(todayData.pain === v ? null : v)}
                className={cn(
                  'h-8 w-8 rounded-full text-xs font-semibold tnum transition-colors',
                  todayData.pain === v
                    ? v >= 7
                      ? 'bg-[#EB0028] text-white'
                      : 'bg-[#FFB547] text-[#0A0A0C]'
                    : 'bg-raised text-[#8E8E96] hover:text-[#F2F2F4]',
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-track">
          <div
            className="h-full rounded-full bg-[#3EE6B0] transition-all duration-500"
            style={{ width: `${Math.max(pct, 2)}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          {GROUPS.map((group) => (
            <div key={group}>
              <p className="app-label-sm mb-2">{group}</p>
              <div className="space-y-1.5">
                {HABITS.filter((h) => h.group === group).map((habit) => {
                  const done = todayData.done.includes(habit.key)
                  return (
                    <button
                      key={habit.key}
                      onClick={() => toggle(habit.key)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-raised"
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                          done
                            ? 'border-transparent bg-[#3EE6B0] text-[#0A0A0C]'
                            : 'border-checkbox text-transparent',
                        )}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                      <span className={cn(done ? 'text-[#6E6E76] line-through' : 'text-[#F2F2F4]')}>
                        {habit.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-[#55555C]">
          Saved on this browser (localStorage). The phone keeps its own on-device copy for this
          module — tick both places if you use them side by side.
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {EXERCISES.map((ex) => (
          <Card key={ex.title} className="p-5">
            <p className="text-sm font-semibold text-[#F2F2F4]">{ex.title}</p>
            <p className="mt-0.5 text-xs text-[#8E8E96]">{ex.subtitle}</p>
            <span className="mt-2.5 inline-block rounded-full bg-[#9B8CFF]/12 px-2.5 py-1 text-[11px] font-semibold text-[#9B8CFF]">
              {ex.dose}
            </span>
            <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-[13px] leading-relaxed text-[#8E8E96]">
              {ex.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 rounded-xl bg-[#FFB547]/10 px-3 py-2 text-[11px] leading-relaxed text-[#FFB547]">
              {ex.caution}
            </p>
          </Card>
        ))}
      </div>

      {showGuide && (
        <Card>
          <CardHeader title="Care guide" subtitle="What helps, what to limit, and when to get checked" />
          <CardBody className="grid grid-cols-1 gap-5 text-sm leading-relaxed text-[#8E8E96] md:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#3EE6B0]">Foods that help</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Anti-inflammatory staples: fatty fish, leafy greens, berries, turmeric/ginger.</li>
                <li>Magnesium-rich foods (nuts, seeds, whole grains) support muscle relaxation.</li>
                <li>Stay hydrated; steady caffeine beats a spike-and-crash pattern.</li>
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#FF4D66]">Foods & habits to limit</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Processed foods, excess sugar and alcohol can worsen inflammation and sleep.</li>
                <li>Long screen sessions with the neck flexed (“tech neck”) — raise the screen.</li>
                <li>Sleeping face-down or on a very high pillow strains the upper neck.</li>
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#FFB547]">Common causes</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Irritation where the occipital nerves exit the skull — tight upper-neck muscles.</li>
                <li>Cervical spine issues (discs, arthritis), whiplash, or prolonged poor posture.</li>
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#FF4D66]">Red flags — see a doctor promptly</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Weakness, numbness spreading down an arm, or trouble walking.</li>
                <li>Fever, stiff neck with fever, or pain after a head/neck injury.</li>
                <li>Sudden “worst ever” headache, vision changes, or speech difficulty.</li>
              </ul>
            </div>
          </CardBody>
        </Card>
      )}

      {HABITS.length === 0 && <EmptyState title="No habits" />}
    </div>
  )
}
