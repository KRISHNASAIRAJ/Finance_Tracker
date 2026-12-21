# Meridian — Feature Implementation Plan

> Status: all planned phases (0–10) are complete. AGENTS.md is the live source of truth;
> this file is the historical feature log.
> Last restructured: 2026-12-17.

## Current state (2026-12-17)

- All planned phases are complete; the app is in maintenance / incremental-feature mode.
- Active work: `feat/permission-onboarding` (pushed, commit `98451c1`) on top of `main`.
- Recently shipped: SMS/email capture grouping with confirmation-first review, Gmail OAuth sync,
  Groq Whisper voice (`ai-transcribe`), all-time portfolio history backfill, holding detail
  screens, finance insights, and the Meridian v2 UI reskin across the modules.
- Open items:
  - Gmail capture end-to-end: create the `meridian` label + bank filter and approve consent.
  - On-device QA for voice, capture notifications and the milk/fuel flows (install the release APK).
  - PR for `feat/permission-onboarding` is blocked until `gh auth login` is done.

## How to read this log

Entries are historical records written at the time of each batch and are not retro-edited.
A "not pushed", "not on device" or "not applied" note describes that moment only and is often
superseded by a later entry. The same goes for the checkboxes: `[x]`/`✅` = done at the time,
`[ ]`/`⬜` = still to do at the time. Batch and section numbers were assigned over many sessions,
so numbers repeat (both copies are kept, adjacent). Where a fact was corrected later, the entry
carries a short `(later: …)` note.

---

# Batch log (newest first)

### Batch 58 — SMS people panel, notice cleanup, one widget, meals design pass (2026-12-18)

> User: don't add someone else's spend to my expenses; show their existing
> entries when I tap a person; stop the repeated notifications; fix the sleep
> lanes; remove the other widgets; the meals screens don't follow the mock.

- [x] **For someone else** in the SMS review: only people who already have
      lent / borrowed entries; the category grid is hidden entirely; the title
      is just "Review".
- [x] **Person card** (tap a picked person): their existing entries (lent /
      borrowed, outstanding) - tap one to add the spend to it - plus a "Has a
      share" toggle and the + / − / −5% / % calculator from the Lent /
      Borrowed screen (quick amount, discount kept as cashback).
- [x] **Store**: a share can target an existing entry (amount + cashback,
      undone exactly), and the full charge can come from a card, bank account
      or wallet.
- [x] **Repeated capture notices**: whenever nothing is waiting for review,
      the notices are cancelled (focus, foreground and manual sync) - a
      duplicate voice of a confirmed payment no longer nags again.
- [x] **One widget**: the Stats and Sleep-only widgets are removed (manifest,
      packages, layouts, drawables, JS); the Clock & Sleep widget stays.
- [x] **Sleep lanes**: a payload without stage data can no longer blank the
      DEEP / LIGHT / AWAKE bars of the same night - the previous stages are
      kept (`keepStagesForSameNight`).
- [x] **Sid's Farm wallet**: a milk delivery deducts from the Sid's Farm
      wallet when one exists (else PhonePe, as before).
- [x] **Meals**: log-sheet tiles restyled to the mock (a readable red Take
      Photo hero, title 16 / sub 12.5, 128dp tiles); Meal Chat replaced by
      Week plan; the edit screen uses uppercase sections, the mock's item
      card, dashed add button and footer; logged meals swipe to Edit / Delete;
      Describe Meal offers up to four suggestions from the last week.
- [ ] Pending: the Sid's Farm / Bagrry's logos (the image lives in the chat -
      it has to be dropped into the repo as a file), and the nutrition-label
      photo → AI → My Foods flow (needs the edge function deployed and a real
      label photo to test).
- [x] Verification: tsc clean on the touched files ✓ · ESLint 0 errors ✓ ·
      981 tests / 116 suites ✓ · release APK builds ✓.

### Batch 57 — editing a logged meal: rebalance, reorder, quick add (2026-12-18)

> User: after logging meals, coming back to add items is all manual with no
> real way to rebalance, restructure or delete items - improve that screen.

- [x] **Saved-food chips** above the item list: one tap adds the food at
      100 g with its per-100 macros (starter foods included).
- [x] **Weight rebalance**: changing an item's quantity (or picking a known
      name) rescales its calories and macros from the saved per-100 values -
      50 g of muesli is 190 kcal, not a hand calculation. Pure helper
      `meals/editItems.ts` (`savedFoodFor`, `rebalanceItem`).
- [x] **Restructure**: up/down arrows reorder the items.
- [x] **Delete any item**, including the last row (it resets to one blank row
      instead of refusing).
- [x] **Design**: the item header now shows the item's own kcal and the
      reorder controls, with the weight and macro grid unchanged below.
- [x] **Header**: the oversized "Nutrition" title is gone (compact header) -
      it took half the screen.
- [x] **Nutrition redesign** (per the HTML mock): the energy card leads with
      the big kcal number and a progress ring, then a 3-column macro grid
      (value / target / bar); a red AI button in the header opens Meal Chat;
      the log sheet leads with a full-width red "Take Photo" hero tile.
- [x] Tests: name matching, weight scaling, own per-100 fallback, untouched
      items. Verification: tsc ✓ · ESLint 0 ✓ · 4 tests ✓.

### Batch 56 — shared spends: multi-person split, name field, no phantom expense (2026-12-18)

> User: why is a transaction for someone else in my expenses; let me split one
> transaction between several people, ask the category only for my share, and
> ask for the transaction name instead of saving the merchant name.

- [x] **Multi-person split** in the SMS review sheet: pick any number of
      people, each gets their own "owes ₹" field. While no amount is typed
      the amount is split evenly between them - so one person picked with no
      amount starts at ₹0 for me instead of the whole bill.
- [x] **Only my share is an expense**: the full amount still leaves the
      card / bank / wallet once, each person's part becomes a lent entry, and
      the remainder (Me · ₹) is the only expense row - the category is asked
      only when that remainder exists.
- [x] **Name field** whenever it is for someone else: it titles both my
      expense and each lent entry; the merchant is only the placeholder and
      the fallback.
- [x] **Bank and wallet sources** supported, not just cards; a newer balance
      alert is respected so the account is never rolled back.
- [x] **Undo** removes every lent entry the split created (legacy
      single-entry rows too).
- [x] Tests: even split, typed shares, over-shares, single and multi person,
      wallet source, no-expense case, undo. Verification: tsc ✓ · 11 split
      tests ✓ · full suite 998/998 ✓ · release APK builds ✓.

### Batch 55 — saved foods seeded, bookmark feedback, per-100 labels (2026-12-21)

> User: the bookmark does nothing; save my daily foods (Bagrry's muesli,
> Sid's Farm buffalo milk) so I add them without typing and calculating.

- [x] **Bookmark feedback**: the icon is filled (mint) when the item's name is
      already in saved foods and outlined otherwise, so a tap visibly does
      something; the saved list below the items updates in place.
- [x] **Starter foods** in the saved library, seeded once (a deleted one
      stays deleted): Bagrry's Muesli 380 kcal / 10 P / 56 C / 12 F per 100 g,
      Sid's Farm Buffalo Milk 89.3 kcal / 3.7 P / 5.1 C / 6 F per 100 ml.
      50 g of the muesli is 190 kcal and 250 ml of the milk 223 kcal.
- [x] **Per-100 field labels shortened** (Cal/100, P/100, C/100, F/100): the
      long ones wrapped and pushed the row out of alignment.
- [x] Changing the weight already re-scales exactly; the sparkles button
      re-estimates with AI at the current weight when the food itself changes.
- [x] Tests: starter foods present, save-by-name replaces instead of
      duplicating, remove, and the 50 g / 250 ml portion maths.
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · meal suites ✓ · release APK
      built locally.

### Batch 54 — all categories, card-only toggle, week planning, HP Pay defaults, IPO lookup (2026-12-21)

> User: all categories aren't visible in the SMS tagging sheet; some payments
> should only touch the card; add Week Planning (place, timing, three
> reminders) and automatic petrol fills; "not interested" IPOs must stop
> notifying.

- [x] **Every category is reachable** in the confirm sheet: the grid shows
      the eight most likely and a "More" tile expands the full list.
- [x] **"Only update card" toggle**: a card-selected message can move the
      card's balance/outstanding without creating an expense row
      (`skipExpense` in the patch); the merchant/category picker hides while
      it is on.
- [x] **Week planning** (`tasks/screens/WeekPlanningScreen.tsx`): a Monday-
      Sunday strip, the day's planned tasks/events (time, place, notes), and
      an add sheet. Each plan arms three reminders - 1 day before, that
      morning (8 AM), 1 hour before - through `scheduleLocal`, dropped when
      already past; deleting a plan cancels its alarms. Pure date rules in
      `tasks/weekPlanning.ts` (tested), plans persisted in `weekPlanStore`.
      Entry: "Week planning" row on the Tasks dashboard.
- [x] **HP Pay defaults**: a fuel capture with no payee opens the fill with
      HPCL Kondapur. Price comes from the last fill and litres are
      amount ÷ price (already). The odometer cannot come from Jupiter
      Connect - another app's data is not readable - so it stays manual.
- [x] **IPO "not interested"**: the reminder planner already skips it; the
      decision lookup now falls back to the IPO name when the feed id
      changed, so a re-listed issue cannot re-arm its closing reminders.
- [x] Tests: week window, the three reminder times, past reminders dropped,
      day grouping, labels (5 new). Existing suites stay green.
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · full jest suite ✓ · release
      APK built locally.

### Batch 53 — Ignore in the sheet header + above the nav bar (2026-12-21)

> User: still no option to ignore while reviewing an SMS capture.

- [x] The footer's Ignore / Cancel sat behind the system navigation bar:
      its bottom padding had no safe-area inset. The footer now adds the
      window's bottom inset.
- [x] An **Ignore** button also sits in the sheet header, next to the close,
      so the action is reachable whatever the window layout does. Both
      buttons share one handler (undo an applied capture first, ignore a
      fresh one, clear its notification, close).
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · release APK built locally.

### Batch 52 — consistent sleep dates, due dates while tagging (2026-12-20)

> User: dates are inconsistent in All Sleep Logs; tagging an SMS expense to a
> person shows the amount but not the due date.

- [x] **Sleep duplicates.** The cloud sync merge concatenated local and cloud
      rows without de-duping, so the same night (tracker + live + cloud copy)
      listed twice until the next app start, and the summary counted them.
      The merge now runs the same `dedupeEntries` as hydration, carrying the
      device-local lane segments onto the kept record first.
- [x] **Sleep date labels.** The list labels a night by its wake-up day now
      (`endTime`), not its start: a session starting after midnight belonged
      to the previous night but was shown under the new day, so two different
      nights shared a date.
- [x] **Due date while tagging.** The "New entry" row shows the due date it
      will save, and each existing lent entry shows its due date next to the
      outstanding amount.
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · sleep suites (16 / 156) ✓ ·
      release APK built locally.

### Batch 51 — payment type asks no category, lent-only people, merchant fallbacks (2026-12-20)

> User: card-counted transactions don't count as expenses and shouldn't ask
> a category; people tagging should be lent-only with a way to add a person;
> the merchant still isn't tagged for a few transactions.

- [x] **No merchant / category on a card bill payment.** A payment moves the
      card's outstanding, it is not a new expense - the confirm sheet now
      asks them only for spends.
- [x] **People tagging is lent-only.** Both the "for someone else" list in
      the confirm sheet and the attribution screen take people from `lent`
      entries (a borrowed entry is the other direction), and the
      attribution screen has a "New person" chip that focuses the free-text
      field.
- [x] **Merchant fallbacks.** An explicit `Merchant:` / `Payee:` /
      `Beneficiary:` field is read first, and when no payee phrase exists a
      VPA named anywhere ("UPI: abc@ybl") is used - still skipping the bank's
      own support mailbox.
- [x] Tests: explicit merchant field, VPA fallback, support mailbox rejected
      (cardSms suite 36 passing).
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · release APK built locally.

### Batch 50 — Ignore is always reachable in the confirm sheet (2026-12-20)

> User: no option to ignore a transaction in SMS capturing.

- [x] **Why it was missing:** after the redesign the actions moved to a pinned
      footer, but the message list kept its old fixed `maxHeight` (computed
      when the actions lived inside the scroll). Header + capped list +
      footer overflowed the window, so Ignore / Cancel were clipped below the
      Save button. The list now just flexes into the space left by the
      header and the footer.
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · release APK built locally.

### Batch 49 — confirm-sheet layout fix + payee prose (2026-12-20)

> User: "See how badly u designed" - the confirm sheet's segmented pills,
> category chips and payment cards collapsed to slivers; the merchant read
> "AS SUCCESSFUL HI KRISHNASAIRAJ".

- [x] **Layout on the right node.** `PressScale` takes layout (width, flex,
      margin) on `wrapStyle` (the outer Pressable) and visuals on `style`
      (the inner view). The width/flex I put on the inner view collapsed every
      chip to its content: type and source segments, category grid and
      payment cards now pass their layout through `wrapStyle`.
- [x] **Payee stops at prose**: "to Zepto was successful Hi Krishnasairaj" is
      ZEPTO, not the whole sentence.
- [x] Tests: the reported Zepto message; the existing Slice / support-mailbox
      cases stay green (34 in the cardSms suite).
- [x] Verification: tsc ✓ · ESLint 0 errors ✓ · cardSms suite ✓ · release APK
      built locally.

### Batch 48 — HP Pay petrol messages are captured (2026-12-20)

> User: "Transaction of Rs.290.20 for purchase of Petrol is successful.
> Regards, HP PAY Team" is not detected for fuel purchase.

- [x] **HP Pay is a payment app, not a bank sender id.** The native bank
      filter only accepted known bank senders/names, so HP Pay messages were
      dropped before parsing. `HP PAY` / `HPCL` / `Hindustan Petroleum` now
      count, with a guard that only a message naming the fuel (petrol,
      diesel, fuel, petroleum, HPCL) passes - HP's cashback notices also
      carry an amount and "credited" and are not purchases.
- [x] Test: the reported message parses as a spend of ₹290.20 and is
      recognised as an HP fuel payment.
- [x] Verification: hpFuel suite ✓ · ESLint 0 errors ✓ · release APK built
      locally.

### Batch 47 — confirm-message redesign, OTP merge, notification clearing, editable expense name (2026-12-19)

> User: update the screens to the attached redesign; a confirmed message's
> notification keeps coming back; the expense tagged to someone has no
> editable name; an OTP and its payment show as two messages.

- [x] **Confirm message redesigned** to the attached reference
      (`confirm-message-redesign.html`): compact source card with a red icon
      well and a two-line preview that expands, solid-red segmented type and
      source controls, a centered oversized ₹ amount with a "Read from
      message" hint, category chips as a four-column icon grid, payment
      sources as two-column cards ("Matches message" on the card the SMS
      names), and a pinned bottom bar (Save + Ignore / Cancel) that always
      shows why a save did not happen.
- [x] **OTP merged into its payment.** An OTP question answered "yes" (its
      stand-in draft row) is resolved when the matching payment alert lands,
      and the draft row is dropped: only the payment stays. Questions now
      resolve from `answered` too, not just `open`.
- [x] **Merged copies keep their ids.** A captured copy absorbed into a
      sibling row is remembered in `mergedIds`, so a notification's entry id
      still opens that row (it used to vanish after a merge).
- [x] **Capture notifications clear.** A native `clearNotifications` bridge
      cancels every posted capture notice; it runs when the sms-inbox deep
      link is handled, after a message is applied or ignored, and when the
      inbox has nothing left to review.
- [x] **Editable expense name.** The attribution screen's summary name is an
      input now; saving writes it back to the transaction's notes
      ("name — note") and uses it for the new lent entry.
- [x] Tests: OTP question resolves when the payment lands, the OTP draft row
      disappears, plus the existing finance suites.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · full jest suite ✓ ·
      release APK built locally.

### Batch 46 — meals by weight from labels and photos, saved foods (2026-12-18)

> User: I'll send nutrient information (mostly images) or save it in the app;
> calculate intake by weight from it, improve the meal logger design, build APK.

- [x] **A per-100 g basis on every meal item.** `MealFoodItem` gains optional
      `grams` and `per100g`: the macros shown are always
      `per100g × grams / 100`, so changing the weight is exact maths instead
      of a new AI estimate. AI items whose quantity carries a weight
      ("200g", "1 cup (240 ml)") enter label mode automatically.
- [x] **Nutrition maths in one pure module** (`meals/nutrition.ts`):
      `scaleMacros`, `per100gFrom`, `gramsFromQuantity` and
      `parseNutritionLabel` (per-100 g tables, per-serving tables with the
      serving weight, kcal or kJ, skipping saturated-fat lines).
- [x] **Confirm screen item cards** now switch between a free portion and
      label mode: WEIGHT (g) + editable per-100 g values with the scaled
      result ("45 g → 203 kcal · 5.4P · 27C · 9F"), or the old quantity +
      macro fields with a "Per 100 g" chip.
- [x] **Saved foods.** A per-100 g library in the meal store (persisted, one
      row per food name): bookmark any item to save it, tap a saved food to
      add it at 100 g with an editable weight, trash to remove. The Log meal
      sheet has a "My foods" tile.
- [x] Tests: scaling, the inverse, zero weights, quantity weights, per-100 g
      and per-serving label tables, kJ conversion, saturated-fat skip.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · full jest suite ✓ ·
      release APK built locally.

### Batch 45 — SMS review saves, merchant names, categories, source picking + Buy list polish (2026-12-18)

> User: reviewing a message and saving did nothing; the merchant is always
> wrong; typing a name should auto-pick the category like Add transaction;
> pick the bank account properly; and the review sheet + Buy list screens
> look bad and congested.

- [x] **A save can no longer silently do nothing.** `applySmsEntry` now
      returns `{ ok, reason }` for every path instead of a bare `return`, and
      the sheet only closes when the store actually recorded the decision -
      otherwise the reason shows above the Save button (a needs_review row
      used to stay pending with no feedback).
- [x] **Stale card hints are dropped.** A remembered card id that no longer
      exists used to preselect nothing visible yet pass the save guard; it is
      validated against the current cards first.
- [x] **Duplicates close as tracked.** A spend already in the ledger is
      marked ignored ("Already tracked") with a confirmation instead of
      staying in review forever; the plan and the apply path share one
      `duplicateSmsSpend` helper.
- [x] **Merchant names.** Bank support mailboxes (`help@slice.bank.in`) are
      no longer read as UPI ids, and "talk to us / drop an email" boilerplate
      is never a payee: the Slice message now yields SNACKBITE instead of
      HELP@SLICE.BANK.IN (whose rename then leaked to every Slice message).
- [x] **Auto category.** More food keywords (ice cream/icecream, snack,
      bakery, cake, dessert, juice, sandwich, pasta, momos, chaat...) so a
      typed name like "Icecream" picks Food & Dining; the review sheet uses
      the same `detectCategoryFor` as Add transaction.
- [x] **Bank account picking.** A UPI/bank message with no card number now
      preselects its matched bank account; a message that names a card never
      does (the SBI Card / SBI Bank double-deduct rule stays).
- [x] **Review sheet redesign** in the Add transaction language: collapsible
      message, segmented type control, big ₹ amount block, category chips
      with icons, ONE source decision (Card / Bank / Wallet segmented)
      instead of three chip clouds, person rows for "for someone else", and
      the inline error line.
- [x] **Buy list polish.** Price inline with the name, completed rows stay
      neutral (no whole-row opacity), and the add sheet folds Link/Notes
      behind one toggle with the actions pinned outside the scroll.
- [x] Tests: support-mailbox merchant + VPA, Icecream/Snackbite categories,
      a no-target save keeping the entry in review with a reason, and a
      duplicate spend closing as tracked.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 957 tests / 112 suites ✓ ·
      release APK builds locally.

### Batch 44 — the sleep card's clock + real Clock-app alarms (2026-12-18)

> User: add a clock like that to the sleep card and set the alarm from there
> instead of going to the Clock app; Mon/Tue/Wed have their own timing and
> the rest of the week another, and it should land in the phone's Clock app.

- [x] **Clock card** (`sleep/ClockAlarmCard.tsx`, first card on Sleep
      tracker): a live analog dial + big digital time, then two repeating
      alarms — Mon–Wed and Thu–Sun — each with its own time (the existing
      round clock dial opens on tap) and switch.
- [x] **Real alarms in the phone's Clock app.** A native `ClockAlarm`
      bridge (`sleep/ClockAlarmModule.kt`) fires
      `AlarmClock.ACTION_SET_ALARM` with `EXTRA_DAYS` (Calendar weekday
      constants) and `EXTRA_SKIP_UI`, so the system rings, snoozes and
      dismisses them; `SET_ALARM` is declared in the manifest. The app never
      rings an alarm itself.
- [x] **No duplicates.** Android has no API to delete an alarm, so the
      schedule's key is stored after a successful write: the action reads
      "In Clock" (opens the Clock alarm list) until something changes, and
      only then does it send again.
- [x] **Home sleep card** shows the next alarm time (the two-group schedule,
      computed per render) under the bed/wake footer.
- [x] Tests: the day groups, the plan, the sync key, next-alarm roll-over
      across days and disabled groups, and the store round-trip.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 953 tests / 112 suites ✓ ·
      release APK builds ✓.

### Batch 43 — notification deep link, duplicate voices, latest balance, wallets, edit sheet, fund charts (2026-12-18)

> User: the capture notification still opens nothing; SMS + email copies still
> show as duplicates; the morning balance message doesn't update the account;
> wallets are zero; the edit sheet offers UPI and Bank (the same thing) but no
> Wallet and no time; the Delete panel is still visible under every task; the
> fund detail chart is flat; the wealth screen has a floating mic.

- [x] **Notification tap.** `MainActivity.onNewIntent` keeps the activity
      intent current and the app re-reads the link on resume (the `url` event
      can fire before JS listens). The capture notification now carries an
      explicit `ACTION_VIEW` intent, and each link is routed once.
- [x] **One notification per payment.** The slot keys on the amount + a
      30-minute bucket: the platform/bank/card voices quote different refs, so
      the ref-keyed slot still stacked three notifications.
- [x] **Duplicates.** SMS + email copies merge even when only one names the
      card. Duplicate review rows persisted before these rules are collapsed on
      the next ingest (same ref, or cross-channel with the same amount, day,
      kind and payee).
- [x] **Latest balance wins.** An applied newer balance alert stops an older
      message from moving the account again (its transaction is still logged),
      and an older balance alert is superseded instead of rolled back.
- [x] **Bank spends apply.** An early return parked every bank spend as
      "needs details" before the bank path could run; SBI bank senders
      (SBIBK/SBIN) now resolve a bank key too.
- [x] **Wallets.** Custom wallets can be added (Bank accounts); Wallet is a
      payment mode in Edit transaction (UPI removed — it is a bank debit), and
      editing or deleting a wallet-paid expense moves the wallet with it.
- [x] **Edit transaction.** A time picker next to the date; the payment mode
      row asks for the account / wallet / card.
- [x] **Task rows.** The swipe action layer is not painted unless the row is
      open or being dragged, so the red Delete panel can never show under it.
- [x] **Fund detail.** Monthly invested is a cumulative line chart over every
      month (extended to the current month for SIPs); P&L since entry is
      charted under Performance with the entry as a dashed zero line.
- [x] **Wealth.** The floating sparkles button is removed (Finance keeps its
      float).
- [x] **Sync.** Table fetches retry twice, and the finance pull runs again on
      foreground (throttled) — a dropped socket no longer needs five taps.
- [x] Tests: SMS + email is one row, persisted duplicates collapse, the newest
      balance wins over a later-confirmed older spend.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 943 tests / 111 suites ✓ ·
      release APK builds ✓.

### Batch 40 — capture reliability, task list cleanup, voice crash (2026-12-17)

- [x] **Gmail capture without a filter.** `gmail-sync` now searches the inbox for
      known bank / card / wallet senders and transaction subjects (3-day window)
      in addition to the `meridian` label. Inbox mail is kept only when it looks
      like a money movement (money figure + transaction word); OTP mail is still
      dropped first. The app prepends the subject to the parsed body
      (`emailCapture.ts`), so "Transaction Alert from …" reaches the parser.
- [x] **Honest Gmail state.** `gmail-status` reports connected only when the
      Vault token exists, and returns the connected Google address. Migration
      `0073_email_connection_account.sql` adds `email_connections.google_email`
      (filled by the OAuth callback, or lazily by gmail-status); the card shows
      "you@gmail.com · Synced 6:42 PM" and offers Disconnect.
- [x] **Capture history is tap-to-edit.** No Edit link or pencil: tapping an
      applied/ignored row opens the editor. Closing it unchanged keeps the
      previous action; an applied/ignored capture is only undone and reopened
      when a changed form is actually saved. Ignore on an applied row undoes the
      ledger writes first.
- [x] **Task list.** Swipe reveals only Delete (solid red); the list clears the
      floating buttons; recurring-series copies collapse after every
      update/delete (one open occurrence per series, nearest occurrence kept)
      and the dropped rows are deleted in the cloud too.
- [x] **Voice crash on unmount.** The recorder cleanup no longer reads the
      released shared object (ref + try/catch).
- [x] **Realized P&L chart.** Uses the all-time merged history (backfill +
      snapshots), so tapping reaches 2023 instead of only 2026.
- [x] **IPO sheet.** Removed the GMP disclaimer, added a per-issue refresh
      button, and a till-date applied/allotted line on the tracker.
- [x] **HP Pay wallet balance.** An HPCL wallet-recharge SMS ("your current
      HP PAY balance is Rs. 323.40") parses as a balance alert with the HP Pay
      issuer; the review sheet offers the wallet chips (HP Pay preselected) and
      applying updates the wallet row with an exact undo.
- [x] **Amazon Pay wallet balance.** Wallet statements ("Updated Amazon Pay
      Balance … Wallet … Gift Cards … Vouchers …") are balance alerts; only the
      Gift Cards figure is stored on the Amazon Pay wallet row, never the total.
- [x] **For-someone-else settles on the attribution screen.** Saving a captured
      spend with "For someone else" applies the card spend and opens
      "Who was this for?" prefilled with the person: add to an existing entry or
      a new one, with the Lent calculator (quick + / −, −5 %, custom %), an
      editable amount, due date and cashback. No silent lent entry any more.
- [x] **Category learning by merchant AND UPI id.** An SMS spend reuses the
      category of the user's last matching transaction (or one whose notes
      carry the same VPA) before falling back to the generic detector.
- [x] **Card matching.** Last-four is compared as digits, ties resolve by bank,
      and the issuer name is a fallback, so "HDFC Bank" in the message finds the
      stored card; the sheet says when nothing matched and lists bank accounts
      for spends (a bank-account spend moves that balance and logs the expense).
- [x] **No more "(SMS)" in the merchant name.** The payee stays clean; the
      origin lives in the note (`Merchant — SMS` / `— Ref …`).
- [x] **Decided captures stay decided.** A kept deep link can no longer reopen
      an applied/ignored capture as "to review" after a remount, and email +
      SMS copies of one payment merge across channels (6 h window).
- [x] **OTP formats.** "123456 is OTP …" and wider OTP-to-code gaps are
      recognised in both the TS parser and the native scrubber, so the code is
      masked before it can ever be stored.
- [x] **Milk detection is delivery-only.** The native notification check now
      needs a real delivery ("delivered", not any "delivery" word) and no
      in-transit / wallet wording, so a PR notification quoting a description
      can never log a milk expense.
- [x] **expo-doctor 18/18.** `expo-asset` (the expo-audio peer) is a direct
      dependency, and the dead `plugins` entries are gone from `app.json`
      (the committed android/ folder never prebuilds).
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 927 tests / 111 suites ✓.
      `gmail-sync`, `gmail-status` and `gmail-oauth-callback` deployed;
      migration 0073 applied to production.

### Batch 41 — widgets: real picker previews + stage lanes that survive duplicates (2026-12-17)

> User: "In widgets it still shows the back or old logo. For the sleep plus clock
> widget the bars for awake, light, and deep (or not at all) are not filling with
> the information that it got during the sleep cycle."

- [x] **The picker shows the widget, not the app icon.** `widget_clock_sleep.xml`,
      `widget_sleep_stats.xml` and `widget_stats.xml` declare `previewLayout`
      (Android 12+; the Stats widget keeps its vector `previewImage` for older
      launchers). The Clock & Sleep block ImageView carries a static vector
      stand-in (`drawable/widget_sleep_block_placeholder.xml`; the same 292x132
      design units and palette as SleepBlockRenderer) so the preview - and any
      failed render - shows the red block with sample lanes, not an empty hole.
- [x] **Lane segments are no longer lost when a night already exists.**
      `addEntry`'s duplicate guard carries the tracker's `stageSegments` onto the
      existing record (a manual log or a cloud row usually has none), and the
      hydration dedupe copies them from the dropped duplicates before keeping the
      earliest record. `autoSave` attaches them to an already-logged non-live
      night too, and the widget push backfills when the stored lanes are empty
      (not only when the field is missing) - the widget lanes no longer depend on
      the 36 h motion timeline surviving.
- [x] Tests: `store.test.ts` (segments kept on a duplicate night),
      `autoSave.test.ts` (segments attached to an existing log).
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 929 tests / 111 suites ✓ ·
      release APK builds ✓.

### Batch 42 — capture matching, review categories, equity charts, bell toggle (2026-12-17)

> User reports: the category showed the card name ("Slice"), the merchant
> stayed the card/bank instead of the payee, one payment arrived as three
> messages, the SBI card picked the SBI bank account, the Mutual Funds screen
> charted equity, the holding lines were flat, the fund performance was
> missing, the capture notification opened Home, the widget picker showed the
> app icon, and Gmail should refresh hourly in the day only.

- [x] **Category detection**: keywords now match at word starts, not as plain
      substrings — "Slice" contains "lic" and every Slice payment was tagged
      Insurance. The review sheet gained a Category field: the user's own past
      categorisation first (merchant, then UPI id), the keyword detector after
      it; it re-detects while the merchant is edited (unless one was tapped) and
      the confirmed category is written into the transaction (card and bank
      paths). `detectCategoryFor` lives in `categoryLearning.ts`.
- [x] **Merchant extraction**: `paid to Miso RRN 123456789012` → `MISO` (ref
      tails dropped, issuer names stripped from the edges, the 42-char cap that
      made a long "paid to …" message match nothing raised to 80).
- [x] **One payment, three voices**: the platform + bank + card messages of one
      payment merge into one row; the kept row is enriched with what the later
      copies know (the card number, the payee) instead of only being dropped.
      Two identical real payments (same sender, different refs) stay two.
- [x] **SBI card vs SBI bank**: a card message that also names an A/c still
      matches the card; a card spend no longer preselects the same bank's
      account, and "paid from bank account" applies to card bill payments only
      (no double deduction from the card and the bank).
- [x] **Equity**: the Mutual Funds list charts the Mutual Funds bucket
      (`allocationHoldingTrend`), holding sparklines use the real NAV/price
      history, a missing scheme code is resolved from the fund name
      (mfapi.in search, cached; direct-growth preferred, never a different
      fund), monthly invested is cumulative (a constant SIP draws a rising
      staircase), and Realized P&L no longer repeats the portfolio chart.
- [x] **Capture notification deep link**: the `meridian://sms-inbox?entry=`
      link retries for 30 s while navigation boots (was 2 s, so a cold start
      landed on Home). The Gmail refresh is hourly at :30, 6:30 AM–11:30 PM IST
      (migration `0074`, applied to production).
- [x] **Bell toggle**: new `BellToggle` in the Meridian kit (bell swings and the
      badge pops in when on; a slash crosses it when off; reduced-motion aware,
      switch accessibility) used for the meal reminders. Local demo of the
      original UI Moments control (MIT) served with `python -m http.server`.
- [x] Tests: word-start category match, RRN merchant, three-voice merge + card
      kept, two real payments stay two, both-A/c-and-card matching, MF trend
      bucket, scheme-code resolution, cloud row redaction.
- [x] Verification: mobile tsc ✓ · ESLint 0 errors ✓ · 939 tests / 111 suites ✓ ·
      release APK builds ✓.

### Batch 39 — health: animated Occipital Care module (2026-11-23)

> User asked to add the occipital-neuralgia exercises/habits (with animation)
> inside Meridian. Implemented on `v4`; not git-pushed.

- [x] New local-first module `mobile/src/modules/occipitalCare/`: `careData.ts`
      (pure exercise/habit definitions, IST day helpers, streak/progress math,
      educational content), `store.ts` (Zustand + AsyncStorage, no Supabase
      table / no sync queue — personal device-only self-care data),
      `components/ExerciseDemo.tsx` (core `Animated` looping figure for warm
      compress, chin tucks, neck tilt/turn, shoulder squeezes and breathing;
      every loop 1.4s, honours reduce-motion) and `screens/OccipitalCareScreen.tsx`.
- [x] Screen has three tabs: **Exercises** (animated demos with play/pause,
      written steps, cautions, mark-done), **Daily habits** (15 grouped habits
      with pain 0–10 log and streaks), and **Guide** (causes, foods, red flags,
      disclaimer). Uses the Meridian v2 kit (`Screen`/`Card`/`Ring`/`Rise`/
      `SegmentedControl`) and dark tokens throughout.
- [x] Navigation: `OccipitalCare` added to `MoreStackParamList` and registered
      in `RootNavigator.tsx`; shortcut added to More → HEALTH and to the
      drawer's DAILY group (later removed from the drawer; the More → HEALTH shortcut stays).
- [x] Verification: typecheck ✓ · ESLint 0 errors (6 pre-existing warnings) ✓ ·
      53 suites / 469 tests ✓ (5 new pure-helper tests).
- [x] Local Android debug APK built successfully (`assembleDebug`, 20m41s) and
      copied to `mobile/Meridian-OccipitalCare-debug.apk` (~184 MB; later removed from the repo per the folder hygiene rule) for the user
      to install. Version still 3008 / 1.0.0-b40 (debug build, not bumped).

---

### Batch 38 — widget: restore DEEP / LIGHT bars on the Clock + Sleep widget (2026-11-17)

> User: "I can see deep light as empty blocks in widgets … earlier it's there
> after new update it's gone." Committed and pushed as `51e4839`.

- [x] `services/sleepWidget.ts`: `lastNightBuckets()` now groups buckets by the
      canonical `nightKeyForMinute(sleepStartMin, sleepEndMin)` rule when the
      sleep window is known, instead of a naive 120-minute gap split. Post-wake
      daytime motion can no longer become the "last night" and leave the
      native widget's stage lanes empty. The window is threaded through
      `computeStageSegments` / `deepMinutes` / `computeSleepWidgetPayload` and
      pushed from `autoConfig`. Gap-split kept as a fallback (no window).
- [x] Widget refresh no longer depends on weather: `useWeather` calls
      `pushSleepWidget()` on every load, and `triggerSleepLiveSync()` (boot +
      foreground) pushes it too. Previously a failed weather fetch left the
      widget showing a stale/empty payload.
- [x] Verification: typecheck ✓ · ESLint 0 errors ✓ · 43 suites / 388 tests ✓
      (2 new `lastNightBuckets` tests); real uploaded buckets still yield
      `deep=4, light=8, awake=13` segments, deep 455 m, score 80. APK
      `3008 / 1.0.0-b40` built for the user to install.

---

### Batch 37 — sleep: raw motion buckets backed up to Supabase (2026-11-17)

> User asked to "store it also in supabase and start push". Not git-pushed.

- [x] New table `sleep_motion_nights` (migration **0055**, applied to
      production): one `JSONB` row per night holding the raw per-minute
      buckets (`id = mn_<yyyy-mm-dd>`, `user_id`, `buckets`, `start_minute`,
      `end_minute`, `bucket_count`), RLS owner policy + Realtime. Cheaper than
      ~720 rows a night.
- [x] `services/sleepMotionCloudSync.ts`: groups `getMotionBuckets()` into
      nights using the same `nightKeyForMinute` rule as inference and upserts
      one row per night. Best-effort (offline never affects tracking). The
      debug "Export motion data" button was removed from the Sleep screen
      afterwards (2026-11-17) at the user's request — the automatic cloud
      upload is unaffected.
- [x] Wired into `sleepLiveSync`: pushes on the hourly background task and on
      every foreground, alongside the night summary and morning notification.
- [x] `scripts/tune-sleep-scoring.js` now also accepts Supabase CLI query JSON
      (rows with a `buckets` column), so once the app uploads, real-night
      tuning is one query + one command.
- [x] Verification: typecheck ✓ · ESLint 0 errors ✓ · 43 suites / 386 tests ✓;
      migration 0055 verified applied (`information_schema` column check).
      APK `3007 / 1.0.0-b39` built for the upload to start on a device.

---

### Batch 36 — sleep: windowed personalised scoring (user-supplied `sleepScoring.ts`, 2026-11-17)

> Not pushed — awaiting review / tuning on real nights. Pure JS, no native or
> DB change (beyond the earlier unapplied 0054).

- [x] Added `modules/sleep/sleepScoring.ts` verbatim from the attached design:
      a weighted −4..+2 minute Cole-Kripke-style window, `unknown` minutes for
      missing buckets, Webster-style rescoring (sub-5-min blips →
      `microArousals`, sub-3-min sleep fragments → awake), and
      `personalCutoff()` using the 85th percentile of the last 7 nights clamped
      to 0.6×–1.6× the preset (9 / 6 / 4 s for low / medium / high).
- [x] `inferSleepSession()` keeps its night grouping, block merging, bedtime and
      wake-time logic; only the fine-grained wake-up detection inside
      `[bedMin, wakeMin]` now uses `analyzeNight()`. `recentNights` (up to 7,
      from the existing night-grouping map) feeds `personalCutoff()`.
      `sensitivity` was added to `SleepInferenceOptions` and passed by all four
      callers (autoSave, live backup, dashboard, summary notification).
- [x] Output extended: `wakeUps` (5+ min only), `interruptions = wakeUps.length`,
      `microArousals`, `sleepMinutes`, `unknownMinutes`, `cutoffUsed`. Stored
      locally on `SleepEntry`; `microArousals` is local-only for now (no new DB
      column). Cloud `wake_ups` stays via migration 0054.
- [x] Caveat carried over from the design: cutoffs are starting guesses. The
      window spreads awake runs (a 7-min break scores as ~12 min), so counts
      differ from the raw motion gaps. Tune against 3–5 real nights using the
      stored `cutoffUsed` / scores before shipping.
- [x] Verification: typecheck ✓ · ESLint 0 errors ✓ · 42 suites / 383 tests ✓
      (9 new tests for the scoring module + updated integration expectations).
- [x] **Migration 0054 applied to production** (2026-11-17): `supabase db push
      --remote --yes` → `sleep_logs.wake_ups JSONB` exists; dry-run now reports
      "Remote database is up to date".
- [x] **Real-night tuning tooling.** Motion buckets live only on the Android
      device (no cloud column, no device attached), so genuine validation is
      not possible from here. Added a "Export motion data for tuning" button to
      the Sleep dashboard (shares `meridian-sleep-buckets.json`) and
      `scripts/tune-sleep-scoring.js`, which runs `analyzeNight` +
      `personalCutoff` on that export and prints each night's cutoff, scored
      minutes, unknowns, wake-ups and micro-arousals. Smoke-tested on 5
      synthetic nights built from saved log time ranges (cutoff 3.6 s, counts
      preserved) — **not** a substitute for real bucket data.

---

### Batch 35 — sleep: remember every wake-up + automatic morning summary (2026-11-17)

> Requested by the user after batch 34: a break during sleep must NEVER end the
> night or ask "was that the end?". Instead, remember interruptions with their
> exact minutes (highlighting those > 15 min) and send an automatic morning
> notification with sleep duration + interruption minutes. **Not pushed —
> awaiting review.** Native unchanged.

- [x] **Inference model** (`sleepInference.ts`): removed `pendingGap` /
      `resolvePendingGap` / the 5–10 min question. Every awake gap before the
      wake window is now a `WakeUp { startMs, endMs, minutes }`, stored on
      `InferredSleep.wakeUps` with `interruptions = wakeUps.length`.
      `LONG_WAKEUP_MIN = 15` marks the ones highlighted in the summary.
      The 2-hour `MAX_MIDNIGHT_INTERRUPTION_MIN` block-split is unchanged, so a
      real get-up still produces a second night record.
- [x] **Persistence / sync**: `SleepEntry.wakeUps` (local + cloud); migration
      `0054_sleep_wake_ups.sql` adds `wake_ups JSONB NOT NULL DEFAULT '[]'` to
      `sleep_logs`; syncQueue alias `wakeUps → wake_ups`; `usePersonalSync` maps
      the cloud value (array or string) back; autoSave, live backup and the
      dashboard all write it. **Migration 0054 is NOT applied yet** (later: applied on 2026-11-17, see Batch 36) — apply
      before installing a build, or sleep_logs sync will hit an unknown column.
- [x] **Automatic morning notification** (`sleepSummaryNotify.ts`): posts once
      per night from the hourly `sleepLiveSync` background task and on
      foreground. Waits 5 min for the night to settle, ignores nights older
      than 14 h, skips deleted nights, and persists the notified night key in
      AsyncStorage (90-key cap) so it can never double-post. Uses the existing
      `sleep-reminders` channel and `scheduleImmediate`. Summary text lists
      every wake-up with minutes and time, with `Long:` / `Others:` groups.
- [x] **Dashboard**: removed the "You were up for a while" card, the minute
      input Modal and the resolved-gap store state; the detected-session card
      now shows the recorded wake-ups. No gap blocks auto-save any more.
- [x] **Verification:** typecheck ✓ · ESLint 0 errors ✓ · 41 suites / 374 tests ✓
      (incl. new wake-up-detail and summary-text tests). No APK build / push.

---

### Batch 34 — sleep: an evening break no longer ends the night (2026-11-17)

> Bug reported by the user: "it started automatically at 9:39 PM and at 10:39
> it ended like morning ... a break comes and it treats that as the end time of
> sleep." Deep-dive confirmed a **minute-of-day comparison bug** in
> `sleepInference.ts`, fixed with a night-aware comparison. App-only.

- [x] **Root cause.** `inOrAfterWakeStart()` compared the gap's minute-of-day
      linearly against the morning wake start (`wakeStartMin` default 06:30 =
      390). The night window wraps midnight (21:30 → 09:30), so an evening
      break at 22:39 (1359) satisfied `1359 >= 390` and was classified as "after
      the wake window". That single wrong boolean (a) set the wake time to the
      22:39 break, (b) suppressed the ambiguous-gap prompt and (c) dropped the
      interruption count. The hourly live backup (`sleepLiveSync`, min 30 min)
      then wrote a bogus `live_` row: 21:39 → 22:39, 60 minutes — exactly the
      reported symptom. The native tracker was NOT at fault: `SleepMotionService`
      never ends a night on movement.
- [x] **Fix.** Added `nightAbsoluteMinute(minute, nightStart, nightEnd)` which
      projects evening and morning minutes onto one increasing timeline (+1440
      for the after-midnight part of a wrapping night). `inOrAfterWakeStart()`
      now takes the night window as required parameters and compares in that
      space, so every evening minute is correctly BEFORE the morning wake
      window. All three call sites (wake time, ambiguous gap, interruption
      count) pass the window.
- [x] **Result (verified by reproduction).** Before: `BED 21:39, WAKE 22:39,
      60m, 0 interruptions`. After: `BED 21:39, WAKE 06:59, 560m, 1
      interruption`. A 5–10 minute evening break now raises the existing
      "was that the end of sleep?" question instead of silently ending the
      night; a real morning movement still ends it.
- [x] **Regression tests** (+9): `nightAbsoluteMinute` timeline, evening cases
      for `inOrAfterWakeStart`, and five end-to-end cases (1-minute break,
      live-backup threshold, 10-minute break prompt, real morning wake, manual
      "Going to bed" anchor). Full suite 40 suites / 369 tests, typecheck and
      lint clean, `assembleRelease` green — APK `3005 / 1.0.0-b37`.
- [ ] **On the device:** install the new APK; confirm a brief break after bed
      no longer produces a ~1-hour night, the night runs to the morning, and
      the interruption is counted. Delete any already-logged bogus 1-hour row
      in Sleep History (the bug row can't be removed automatically).

---

### Batch 33 — weather fix, avatar temperature, service issues, motion, sync, cleanup (2026-11-16)

> App-only batch. The website was deliberately NOT touched and was not deployed.
> Marked done locally; pushed to `origin/v4` with the final release build.

- [x] **Weather actually fetches now.** `services/weather.ts` was silently
      returning `null` on every failure (no location prompt, no city picker,
      `minC` read from the max array). Added typed `WeatherFailure` reporting,
      explicit `ensureLocationPermission()`, a location-services check, a
      manual-city fallback (`fetchWeatherForCity` + sheet UI), forced refresh,
      a 3-hour freshness cache, and rejection of bogus/missing temperatures.
- [x] **The top-right avatar shows the live temperature** (inside the red
      circle) instead of the account initial, with a bottom sheet for
      condition / feels-like / low / high / humidity, "Updated N min ago",
      Refresh, Enable location and Choose city. Profile stays in drawer / More.
      A shared `useWeather` hook drives both the avatar and the widget push.
- [x] **The widget no longer invents 24°.** With no real reading it shows `--`
      instead of a fake placeholder; the GPS fix now reaches the native
      Open-Meteo fetch reliably through the JS payload.
- [x] **Sync completeness.** `usePeopleSync` and `useMedicationsSync` are now
      mounted globally (they used to run only when their screen opened), and a
      new `useUniversalSync` hydrates `weekly_diary`, `career_events` and
      `vehicle_service_issues`, which had no pull at all. Migration `0052`
      idempotently reconciles the whole Realtime publication.
- [x] **Issues to report at the next service** — a new section inside the
      existing Service screen (`VehicleSpendScreen`), not a new bottom-nav tab.
      Add with title / notes / severity / odometer, mark fixed, reopen, delete,
      show fixed. Migration `0053` adds `vehicle_service_issues` with RLS,
      index and Realtime; a local-first Zustand store enqueues every change.
- [x] **Fuel-fills flicker fixed.** `AllFuelFillsScreen` seeded its vehicle from
      `vehicles[0]` before async hydration and subscribed to the whole store.
      The active vehicle is now derived per render with selector subscriptions;
      the same pattern was applied to the other garage screens.
- [x] **Reanimated motion.** Installed the SDK-54 compatible `react-native-reanimated`
      + `react-native-worklets`, added shared `ScreenEnter` / `SpringPress`
      primitives and wired `ScreenEnter` into the universal `Screen` frame, so
      every screen gets a short fade/lift on top of the existing `Rise` staggers
      and native-stack transitions. Honours reduce-motion.
- [x] **Cleanup / docs.** Removed the unreferenced old `PetrolVault-backup-*.json`,
      corrected `mobile/AGENTS.md` to the SDK 54 docs (it pointed at v57), and
      bumped the release to `versionCode=3004 / 1.0.0-b36`.
- [x] **Verification:** typecheck ✓ · ESLint 0 errors ✓ · 40 suites / 360 tests ✓
      · `assembleRelease` ✓ (Reanimated worklets present in the bundle).
- [ ] **On the device (hand over to the user):** location prompt appears and
      the avatar/widget show the real temperature; the widget keeps updating
      with the app closed; issues added on the app are visible in the cloud;
      no one-frame flash when opening Fuel fills; screen entrances are smooth.

---

### Batch 32 — removed the decision-first layer; app back to batch 29 (2026-11-16, not pushed)

- The user did not want the new decision-layer screens. Reverted batch 30 in
  full: deleted `docs/tracend/`, `mobile/src/modules/decision/` and
  `mobile/src/shared/featureFlags.ts`, and restored `AGENTS.md`, `PLAN.md`,
  `MainHomeScreen.tsx`, `MoreMenuScreen.tsx`, `RootNavigator.tsx` and
  `navigationRef.ts` to their batch-29 state (kept the `adb4e6b` cleanup).
- Removed the temporary `BUILD31 1.0.0-D31 DECISION LAYER` marker from Home.
- Kept the batch-31 build fixes on purpose: `expo-updates` stays disabled in
  the native manifest + `app.json` so a stale cached EAS update can't override
  the embedded bundle, and the version stays installable (`versionCode=3000`,
  `versionName=1.0.0-b32`) so the APK replaces the current install.
- **Repo cleanup (same batch):** removed the widget-tuning harness
  `docs/design/preview/` (6 files — a stale Codespaces playground whose numbers
  were already ported to `GEOMETRY.md` + the Kotlin renderer), the duplicate
  `docs/design/SleepBlockRenderer.kt` snapshot, the one-off
  `docs/fixes-report-2026-11-14.md`, the unused Vite template assets
  (`web/src/assets/{react.svg,vite.svg,hero.png}`, `web/src/App.css`,
  `web/public/icons.svg`) and the dead `supabase/functions/_shared/claude.ts`.
  Every removed file was verified to have zero references. Earlier batches in
  this log still mention the preview tool — those are historical records, not
  live paths. `docs/design/GEOMETRY.md` remains the source of truth.
- Cleared only regenerable local caches (Metro, Gradle, `web/dist`,
  `supabase/.temp`); kept `node_modules` and the release APK.
- No push — local only, pending user review.

---

### Batch 29 - garage UX + time picker: whole-card taps, consistent averages, combined breakdown, tappable digits (2026-11-16)

- Garage dashboard FUEL / SERVICE / PER KM tiles: the WHOLE card is now
  the tap target (opens AllFuelFills / AllMaintenance / VehicleSpend
  respectively); only the "+ Add" quick actions stay as inner buttons.
  Previously only the small action texts ("View fills", "7 logs",
  "Breakdown") were pressable.
- Efficiency card consistency: the big readout averaged the last 3
  fills while the chart showed 6 bars (label "LATEST 3 FILLS AVG" vs
  toggle "Latest 6" vs chart avg line - three numbers describing two
  different sets). The big number and the label now describe the same
  window the chart shows: avg of the 6 bars, "LATEST 6 FILLS AVG"
  (real count when fewer). Overall view unchanged; trend chip
  (last-3 vs prev-3) unchanged.
- VehicleSpend (Breakdown) screen: was maintenance-only ("TOTAL
  SERVICE SPEND") while the dashboard PER KM tile divides fuel +
  service by km. Now TOTAL SPEND = fuel + service with a visible
  split ("Rs X fuel + Rs Y service . N logs") and a per-km line
  (same maths as the tile). VehicleReportsScreen already combined
  both - unchanged.
- TimePicker + DateTimePicker: tapping the hours or minutes digits in
  the digital readout switches the dial mode, so the hand you drag is
  the unit you tapped (active unit highlighted red). The hint text
  under the clock ("Tap the hour, then drag the dial - tap AM / PM
  above to switch." / "Tap AM / PM to switch") is removed; the
  DateTimePicker hint also duplicated the date label. AM/PM chip
  stays tappable.
- [x] Typecheck + ESLint clean (0 errors, 6 pre-existing warnings).
- [x] Local release build assembled (embedded JS bundle verified
      contains the new strings) - the debug variant does NOT bundle
      JS (debuggableVariants skips it); CI builds app-release.apk,
      which is what the user installs.
- Not pushed yet (user instruction: hold until they finish testing).

---

### Batch 28 - widget: block +20% area (94/3/3) and alarm cell shows "6:45 AM" (2026-11-16)

- User asked for the whole red block 20% bigger, texts included; one
  bitmap means a width change scales everything uniformly. Width +20%
  is impossible (85.8% -> would need 103% of the row), so the exact
  achievable "20% larger overall (area)" was implemented: block width
  x1.095 = area x1.20.
- widget_clock_sleep.xml: block row weights 7.1 / 85.8 / 7.1 ->
  3 / 94 / 3 (block = 94% of the row).
- ClockSleepWidget.blockWidthPx: bitmap factor 0.859 -> 0.94 so the
  larger placement stays crisp (bitmap >= displayed size).
- GEOMETRY.md placement section updated (inset 10.2 units, 94%,
  spacer 3 / ImageView 94 / spacer 3).
- preview: geometry.json widget.block now { x 10.2, y 111.7, scale
  1.095 }; widget.html applies block.scale; new compare.html renders
  old vs new side by side (also screenshotted via headless Edge to
  block_size_compare.png (local artifact, since deleted), 2x zoom, exact renderer
  code - not committed, local artifact).
- User's phone screenshot showed the ALARM cell as "Tue 6:45" - the
  Batch-27 build kept the weekday prefix and "Tue 6:45 AM" clipped at
  9sp maxLines=1. Per user request the weekday prefix is now dropped
  entirely: ClockSleepWidget.nextAlarmLabel returns time only, "6:45
  AM" (SimpleDateFormat "h:mm a", Locale.US, uppercase by default).
  The JS fallback formatAlarmLabel already matches.
- [x] Build: :app:assembleDebug + :app:lintDebug BUILD SUCCESSFUL
      (APK 11:02, exit 0, no lint errors).
- Note: user confirmed Batch 27 on the phone (11:48PM / 7:00AM labels
  visible in their screenshot).

---

### Batch 27 - widget: port user's live-tuned block values + AM/PM labels (2026-11-16)

- Source of truth: user edited `docs/design/preview/geometry.json` in
  Codespaces (commit `4761da9`) and asked for an exact port, no diversions.
- `SleepBlockRenderer.kt`: SLEEP label x 2 -> 12, size 11 -> 13; duration
  x 170 -> 178, size 25 -> 27; Score text x 170 -> 171, baseline 48 -> 46
  (score track stays 226..276 / y 41..45). Silhouette, lanes, colors,
  times untouched.
- Time formats per user's samples: bed/wake now "11:48PM" / "7:00AM"
  (`formatShortClockLabel` in sleepWidget.ts), alarm value uppercase
  "6:45 AM" (`formatAlarmLabel` TS + `nextAlarmLabel` in
  ClockSleepWidget.kt drops the `.lowercase()`). The "EEE" weekday
  prefix ("Tue 6:45 AM") is KEPT on the phone for next-day alarms —
  flagged to the user, one-word change if they want it gone.
- `geometry.json`: restored `canvas.w` 0 -> 292 (accidental edit in
  `4761da9`; a 0-width canvas cannot render). The user's widget-section
  tweaks (stats valueSize 19 -> 17, alarmText "6:45 AM") are
  preview-card values; the phone card chrome is the compact XML layout
  (9sp values), so no XML change was made for those — flagged.
- `GEOMETRY.md` updated to the same numbers.
- [x] Build: `:app:assembleDebug` + `:app:lintDebug` BUILD SUCCESSFUL
      (fresh APK 10:36, no lint errors), `tsc --noEmit` clean,
      geometry.json parses.
- Note: this session the mobile/AGENTS.md reminder points at Expo docs
  (v57, later corrected to the SDK 54 docs in Batch 33); no Expo API surface was touched (native widget + TS formatters
  only), so no doc lookup was needed.

---

### Batch 26 - widget: single-bitmap SLEEP block per GEOMETRY.md (2026-11-16)

- [x] PLAN MODE findings: the XML pill (separate tab layer-list + weighted
      ProgressBar lanes + sp-based text) could not match GEOMETRY.md:
      tab too narrow, body top-right squared by hand, 6dp tracks/bars,
      awake lane clipped to 4 bars, sp text broken by the device font
      scale, BED/WAKE invented lane rows, score as a 2dp ProgressBar.
- [x] New `SleepBlockRenderer.kt` (widgets package) draws the WHOLE block
      into one Bitmap: silhouette path with the raised tab (starts x=152,
      width 140, protrudes 34, flush right edge, concave fillet), SLEEP
      caption, duration + Score row (track + fill = score %), lane labels
      (#FFE3E8), tracks (black 16%), dotted awake line (black 40%, round
      dots every 5 units), plump 10-unit bars (#5A0012 / #FFC2CC / #FFFFFF,
      min width 5), bed/wake times on one baseline (#FFE3E8). Uniform
      scale s = widthPx / 292. No-data night renders the chart with an
      empty tab (duration em-dash) and NO score row (score = -1 hides it);
      no data is invented.
- [x] Layout: the RelativeLayout pill and ALL its children (tab, SLEEP
      caption, chart RelativeLayout, 12 lane ProgressBars, score
      ProgressBar, BED/WAKE rows, no-sleep caption) replaced by a
      three-child horizontal row: empty weighted LinearLayout spacers
      7.1 / 85.8 / 7.1 around `ImageView#clock_sleep_block` (0dp width,
      wrap_content, adjustViewBounds, fitCenter) - per GEOMETRY.md
      placement. (`View`/`Space` are rejected by the RemoteViewLayout
      lint check, hence empty weighted LinearLayouts.)
- [x] Kotlin: `setImageViewBitmap` with width = 85.9% of the widget's
      declared width (OPTION_APPWIDGET_MIN_WIDTH x display density).
      Stage segments mapped 0..1 fractions to percent-of-night Segs
      (start*100, end*100), drawn unmerged. Removed trackWidthPx /
      mergeToLimit / bindSegments and the four-slot id arrays; unused
      drawables deleted (widget_sleep_pill, widget_sleep_score_track,
      widget_sleep_lane_track, widget_sleep_*_bar, widget_sleep_awake_dots,
      widget_sleep_dots, widget_sleep_rem_bar). Kept widget_sleep_stats_*
      (separate sleep-only widget) and widget_clock_sleep_bg.
- [x] docs/design/ created: GEOMETRY.md, SleepBlockRenderer.kt,
      widget_polished_design.svg. (expected_sleep_block_preview.png is
      an inline chat attachment; could not be materialised as a file -
      drop it into docs/design/ if you want it tracked.)
- [x] :app:assembleDebug OK; :app:lintDebug OK (0 errors; the
      NestedWeights/UselessLeaf warnings are inherent to the
      GEOMETRY.md-prescribed three-child row).
- [ ] Device verification on the phone (install app-debug.apk, widget
      redraw): tab about half the block width protruding about a quarter
      of the body height, flush right edge; smooth concave fillet on the
      tab's left; tracks visible in all three lanes, bars plump pills;
      LIGHT lane reads pale pink (not hairlines); labels same pale pink
      as the times and noticeably larger; NO stray vertical lines inside
      any lane.
- NOTE: Batch 25's working-tree changes (uncommitted) are superseded in
      this rework; drawable widget_sleep_pill.xml is deleted. Also note:
      widget_clock_sleep.xml was accidentally truncated to 0 bytes by a
      botched sed run mid-session and rewritten from the in-session read
      plus the new design; the XML block (date/clock/stats rows) is
      unchanged in content, only re-encoded clean UTF-8 and re-commented
      (the old file carried U+FFFD replacement chars).

---

### Batch 25 - widget: fill the red bar perfectly; flat bottom-right of the pill (2026-11-16)

- [x] The red pill no longer has a dead gap at the bottom (the area under
      the wake time used to be empty). The DEEP / LIGHT / AWAKE rows and
      the BED / WAKE rows now live in ONE vertically-stretched column
      (`weight=1`, `minHeight=10dp` each) inside the pill — the five rows
      share the pill's full height equally at any 2x2 cell size / font
      scale, so the bar is always perfectly filled.
      - BED and WAKE are now lane-style rows (30dp label column like
        DEEP/LIGHT/AWAKE, pale-pink #FFD6DE, value next to the label),
        not loose bottom-pinned text.
      - The empty-state "No sleep data" caption still overlays the column.
- [x] Kotlin: visibility toggles now target the BED/WAKE *rows*
      (`clock_sleep_bed_row` / `clock_sleep_wake_row`) instead of the time
      TextViews alone; the chart RelativeLayout fills the pill between the
      island and the bottom padding.
- [x] The bottom-right corner of the red pill is FLAT now — body
      `bottomRightRadius` 12dp → 0dp, and the raised tab's bottom-right
      corner → 0dp (left side stays 15dp-rounded for the concave scoop).
      The outer right edge of the red mass runs perfectly straight down
      and joins flatly with whatever is flush with it.
- [ ] Device verification: pill filled with BED/WAKE rows at the bottom,
      no empty gap; right edge straight; 2x2 height still intact.

---

### Batch 24 — time picker hands/AM-PM round two; widget bed/wake fix (2026-11-16)

- [x] `ClockFace.tsx`: when the hour is being edited (hours mode) the HOUR
      hand now sits exactly on the number being tapped/dragged (snapped
      to 30° steps). In minutes mode it shows the true clock offset
      (hour + minute/60). Tapping the hour text only moves the hour
      hand; tapping the minute text only moves the minute hand — the
      two hands are fully independent.
- [x] AM/PM moved OUT of the dial centre — the centre is back to just
      the time (`HH:MM`), and the centre touch zone shrank with it
      (52dp x 24dp). The period is edited in the popup header instead:
      the small period chip next to the time flips AM <-> PM on tap
      (`TimePicker.tsx` header, `DateTimePicker.tsx` time summary —
      the "AM" you already see there is now tappable and red to signal
      it). Both popups updated.
- [x] Widget: removed the small black block on the red pill (the black
      8dp fillet item in `widget_sleep_pill.xml`) — the concave scoop is
      now formed naturally by the tab's rounded left cap over the body's
      straight top edge. The Kotlin island is unchanged (single-line
      duration + Score row).
- [x] Widget: fixed the bed/wake labels being pushed onto the stats row
      on 2x2 cells with large font scales — date 9sp, clock 19sp, pill
      margin 2dp, chart starts at 26dp, lane rows 7dp, pill paddings
      tighter, dividers 12dp.
- [x] tsc clean · ESLint 0 problems · 337/337 unit · e2e 9/9 ·
      native `processDebugResources` + `compileDebugKotlin` ✓.
- [ ] Device verification: (a) toggle AM/PM in the popup header chip;
      (b) hour edit — hand under the finger, minutes untouched, and
      vice versa; (c) widget — no black block, wake/sleep times fully
      visible inside the pill.

---

### Batch 23 — time picker popup: AM/PM finally tappable, moved under the HOUR text (2026-11-15)

- [x] `ClockFace.tsx`: the dial's PanResponder no longer claims touches that
      land on the centre readout zone (bounding box `CENTER_ZONE`, 82dp x
      36dp from the centre) — the hour text, minute text and the AM / PM
      pills now reliably receive their taps instead of the dial.
      - Tapping the hour text edits the hour — the dial only moves the hour
        hand (minutes stay untouched); tapping the minute text edits the
        minute — only the minute hand moves. The active unit turns red.
      - The AM / PM pills live directly **under the hour text** (the hour
        column), not centred under the whole readout — tapping a pill flips
        the period and only re-anchors the hour (+/-12h).
      - Pills got slightly larger tap targets; the readout row aligns the
        big line (lineHeight 38) so the colon and minute text sit flush
        with the hour text.
      - The centre zone replaces the previous "Pressables always win"
        assumption, which evidently did not hold up on device.
- [x] Tests: no unit coverage for this UI (no component tests existed) —
      tsc clean, ESLint 0 problems, 337/337 unit, e2e 9/9.
- [ ] Device verification needed: open any time picker (Sleep → night
      window, Tasks → reminder, Expense) and tap AM / PM under the hour.

---

### Batch 22 — Clock+Sleep widget: pill rebuilt to the design reference (2026-11-15)

- [x] **Pill content fits the 2x2 box.** Root cause of the half-clipped
      `7H 45M` / `Score 50` and the missing AWAKE lane + bed/wake times: the
      combined two-line island text and the chart overflowed the red tab,
      so the dark-ink glyphs landed on black and the overflow rows were
      pushed under the stats row.
      - The island is now: duration on ONE line (12sp bold, `#1A0006`) with
        a `Score 55` row directly below (5sp `#3A0010` + the 2dp ink track)
        — matches the design reference exactly.
      - Fixed geometry everywhere: root padding 5dp, date 10sp, clock 22sp,
        tab 88dp x 30dp (15dp radius), chart starts at a fixed 30dp from the
        pill top, lane rows 8dp, bed/wake (5sp `#FFD6DE`) directly below the
        AWAKE lane. Nothing can overflow onto the stats row any more.
      - SLEEP caption sits in the black notch (5sp `#A8A8A8`), aligned to
        the tab's vertical centre.
      - `combinedDurationAndScore` removed; score label + track are their
        own views (hidden when there is no real night).
- [x] `widget_sleep_pill.xml`: tab grew to 88dp x 30dp (body top 24dp,
      fillet at 18dp) — the raised-tab silhouette from the reference.
- [x] `:app:processDebugResources` + `:app:compileDebugKotlin` ✓.
- [ ] Device verification needed: install APK, compare against the
      reference image side by side.

---

### Batch 21 — sleep inference: mid-night phone use no longer ends the night (2026-11-15)

- [x] **Tier 1 — gap rules reworked in `sleepInference.ts`.**
      - A still run shorter than `MIN_SLEEP_RUN_MIN` (20 min) is a rest, not
        sleep — it no longer pulls the bedtime earlier (a phone resting at
        23:00 before the user fell asleep is never counted).
      - The wake time is now the last awake gap that starts at/after the
        wake window (the wake-up), or the end of the block / wake-window end
        otherwise. The `endingGap` rule that truncated the night at the
        first gap > 10 min anywhere is REMOVED — a 10-minute phone check at
        02:00 no longer ends the sleep.
      - Still runs are merged across interruptions of up to
        `MAX_MIDNIGHT_INTERRUPTION_MIN` (120 min) — a 45-minute phone use no
        longer splits the night and drops the second half. A longer gap is a
        real get-up and splits the block (the longer half wins).
      - Interruptions now count every pre-wake-window gap of up to 5 min,
        and every longer gap up to the cap (a long scroll is an interruption;
        the night continues). A gap at/after the wake window is the wake-up
        and never a counted interruption. A 5–10-minute pre-wake gap still
        asks the user in the morning (unchanged).
      - `isAwakeSample`/`isStillSample` centralise the awake/still rule;
        `currentStillness` and the stage lanes share it.
- [x] **Tier 2 — screen-on counter in the native tracker.**
      `SleepMotionService` checks `PowerManager.isInteractive` per sample
      and stores `screenOnSeconds` per minute bucket (`o`) alongside the
      sustained-movement counter (`s`); it is persisted and exposed through
      `SleepMotionModule.getBuckets`. JS buckets carry `o` (undefined for old
      buckets). A minute with the screen interactive is **definitely awake**,
      overriding the motion threshold — a perfectly still phone being scrolled
      still counts as awake. `isAwakeMinute` (DEEP/LIGHT/AWAKE lanes) uses
      the same rule so the chart agrees.
- [x] Tests: new cases — >10-min gap (long interruption), 45-min gap,
      >120-min cap split, pre-sleep rest not counted as bedtime, screen-on
      minutes as definite wake-ups. 337/337 unit, e2e 9/9, Kotlin compile ✓,
      tsc/ESLint clean.
- [ ] Device verification needed: install APK, re-test mid-night phone use.

---

### Batch 20 — auto-motion delete root cause + pill overflow fix (2026-11-15)

- [x] **Auto-detected sleep logs re-created themselves after deletion.**
      `SleepDashboardScreen.refreshAuto()` (runs on screen open + every 30 s)
      auto-saved a settled motion-detected night whenever no matching entry
      existed — the exact night the user had just deleted (the motion buckets
      still describe it, for ~18 h). It now checks the range tombstone before
      saving; a manual "Save" tap can still re-create deliberately.
      (Manual logs never resurrected: they are never auto-created.)
- [x] **Red-pill text overlap** — content stacked ~80 dp of pill children
      into the ~73 dp 2x2 space (island 30 + chart 42 + bed/wake 8), so the
      lanes collided with the bed/wake line. Tightened inside the pill
      only: island marginTop 3→1dp + paddingStart 12→8dp, pill gains
      paddingTop=2dp, chart marginTop 2→1dp, lane rows 12→**9dp**, gaps
      3→2dp, bed/wake marginTop=1dp. Clock/date/stats row unchanged.
- [x] tsc ✓, ESLint ✓ (0 errors), 333/333 unit ✓, e2e 9/9 ✓,
      `:app:processDebugResources` ✓ (layout valid). NOT yet device-verified.

---

### Batch 19 — widget text shrink + sleep-delete root-cause fix (2026-11-15)

- [x] **Widget sleep-block text sizes reduced** (reported overlap): island
      duration span 10sp → **8sp bold**, score span 6sp → **5sp**, SLEEP
      caption 6sp → **5sp** (#8A8A8A, 0.15em), lane labels 6sp → **5sp**
      (#FFE3E8, 0.11em), empty-state caption 6sp → **5sp**. Bed/wake 5sp and
      stats row unchanged.
- [x] **Root-cause: the sleep cloud pull was silently dead since Batch 17.**
      `usePersonalSync` required `../finance/financeFormat` — a path that
      does not exist from `modules/personal/hooks/` (it is
      `../../finance/financeFormat`). The require threw into the surrounding
      try/catch and the whole SLEEP block (re-add, live-refresh, tombstone
      guard) silently no-oped on device, so the pull could never heal local
      state — and the tombstones never ran. Fixed; unused require removed.
- [x] **Tombstones now cover the night's full local-day range** (bed day +
      wake day, written in ONE read-modify-write — two independent writes
      race and one clobbers the other). autoSave, live push, and the cloud
      pull check the range; the pull skips rows whose wake day was
      tombstoned even if the bed day differs (night straddling midnight).
- [x] Tests: new range-tombstone test (bed/wake day match, unrelated night
      rejected); deleteEntry flush test made deterministic. **333/333 unit**,
      e2e 9/9, tsc/ESLint clean, Kotlin + resources compile ✓.

---

### Batch 18 — widget fallback rewrite (2026-11-15)

- [x] **Bitmap path REMOVED.** "An error occurred while loading widget"
      persisted on device through the 600x200 -> 320x112 cap, so the chart no
      longer rides the RemoteViews transaction at all. Tracks and the AWAKE
      dotted timeline are drawable backgrounds again; the bars are horizontal
      `ProgressBar`s positioned by padding (the spec's sanctioned fallback) —
      the payload stays integers and strings.
- [x] Bars capped at **4 per lane** (spec fallback). Lanes with more segments
      are merged closest-gap-neighbours-first until 4 remain — display-only
      union of ranges, no data invented. Empty lanes still draw the track.
- [x] Kept from Batch 16/17: 6sp labels (#FFE3E8, 0.11em), bed/wake 5sp
      #FFE3E8, SLEEP #8A8A8A 0.15em, stats labels 0.17em, tab duration
      `#1A0006` bold / Score `#3A0010`, card border `#2A2A2A`, "No sleep
      data" caption + empty-state hiding, segment end clamping.
- [x] **Delete strengthening:** `deleteEntry` now also best-effort deletes
      the cloud row immediately by id (the queued delete stays as the
      offline path). Tombstones + the live-sync/auto-save/pull guards from
      Batch 17 remain. On-device check still required: with v4 code the
      entry must vanish instantly and stay gone.
- [x] Kotlin + resources compile green, tsc ✓, ESLint ✓, sleep suites ✓,
      332 unit ✓, e2e 9/9 ✓. **Not yet device-verified.**

---

### Batch 17 — sleep delete resurrection fix + widget payload shrink (2026-11-15)

- [x] **Sleep logs could not be deleted — they came back.** Root cause: on
      every app open/foreground the auto-save re-created the night from the
      surviving motion buckets, and the hourly live backup re-pushed
      `live_<day>` to `sleep_logs` — both after an explicit delete.
- [x] **Tombstone list** (`modules/sleep/deletedNights.ts`): deleting an
      entry stores the night's local day key in AsyncStorage
      (`meridian-sleep-deleted-nights`, capped at 90). The auto-save, the
      live backup (which also best-effort deletes the cloud `live_` row) and
      the cloud pull (no re-add, no live-refresh) all check it.
- [x] **Widget "an error occurred while loading widget"** — the rendered
      chart bitmap was ~175–480 KB and OnePlus-style launchers reject the
      whole RemoteViews payload past a few hundred KB. Bitmap now capped at
      ~320 x 112 px (~143 KB) with bar geometry derived from `u` so the
      2 dp minimum holds at any size. On-device check needed; if it still
      errors, remove + re-add the widget instance once.
- [x] Tests: new `deletedNights.test.ts` (tombstone round-trip, 90-cap,
      auto-save skip, store tombstones on delete) — **332 unit green**,
      e2e 9/9, tsc/ESLint clean, Kotlin + resources compile.

---

### Batch 16 — widget chart redraw: one Canvas bitmap (2026-11-15, unpushed)

- [x] **Drawing method changed** — the sleep stage chart is now drawn into
      ONE Canvas bitmap at render time and set via `setImageViewBitmap` on
      `ImageView#clock_sleep_chart_image` (≤ 600 x 200 px, ARGB_8888, inside
      the RemoteViews binder budget). The 12 padding-ProgressBar slots and
      the 4-segment cap are gone — exact rounded shapes, unlimited segments.
- [x] Tracks 6dp rounded (black 16%), AWAKE dotted line (black 40%, 2dp dots
      / 5dp gap), bars 6dp fully rounded, min 2dp wide, DEEP `#5A0012`,
      LIGHT `#FFC2CC`, AWAKE `#FFFFFF` — drawn in px, clamped to the night,
      empty stage = track only, one-stage-night = full-lane bar.
- [x] Lane labels → **6sp**, letterSpacing 0.11em, `#FFE3E8` (DEEP / LIGHT /
      AWAKE in their own 30dp column). Bed/wake under the chart → **5sp**,
      `#FFE3E8`. SLEEP caption grey `#8A8A8A`, spacing 0.15em. Stats-row
      labels letterSpacing 0.17em.
- [x] Tab: duration bold ink **`#1A0006`**, "Score NN" **`#3A0010`** (colored
      spans). Card border → `#2A2A2A` (1dp).
- [x] Empty night: tracks drawn + centered **"No sleep data"** caption (6sp,
      `#FFE3E8`); bed/wake and the score line hidden. No data invented.
- [x] Data mapping (display only): start % / end % clamped 0..100 in JS
      (`readSegments`) and again natively; `__DEV__` segment log in
      `computeStageSegments` (stage + start/end %) for verification.
- [x] Kotlin compile ✓, resources link ✓, tsc ✓, ESLint ✓, sleep/widget
      suites ✓ (119). NOT yet on device — nothing pushed.
- [ ] On device: all three lanes readable (Deep usually empty — 20-min
      `DEEP_RUN_MIN` unchanged by design); "No sleep data" caption on a
      cleared log; tab fillet; labels at 6sp.

---

### Batch 15 — sleep tracker: hourly cloud backup + no mid-night resets (2026-11-15, unpushed)

- [x] **The night no longer restarts on movement** — `SleepMotionService.handleMovement`
      used to zero `sleepSessionStart` on *any* movement sample (any roll-over
      re-based the "slept X h Y m" accounting and made JS-side inference feel
      like a fresh session). The session start is now kept for the whole night;
      the stillness streak still resets on movement (that is what STILL FOR
      means) and the timeline records the interruption — the JS inference
      splits interruptions from the buckets (≤5 min = interruption, 5–10 min =
      ambiguous, >10 min = night ended).
- [x] **The "good morning" banner fires once per day** (persisted
      `detected_date`) and **only inside the wake window** — a 2 AM roll-over
      can't post it and it can't fire twice in one morning.
- [x] **Hourly cloud backup of the in-progress night** — new
      `services/sleepLiveSync.ts`: a background-fetch task
      (`meridian-sleep-live-sync`, `minimumInterval: 3600`) upserts a stable
      live row into `sleep_logs` (id `live_<yyyy-mm-dd>`, source `auto-motion`)
      from the recorded timeline every hour (and on every app open/foreground),
      so the cloud/web always sees the running night. Stale live rows are pruned
      once a final entry exists for the same night. **Honest cadence caveat:**
      Android treats `minimumInterval` as a floor — real cadence can stretch
      (Doze); the launch-time and foreground pushes keep it fresh whenever the
      user opens the app.
- [x] **One row per night end-to-end** — the final `autoSave` promotes the live
      row (`live_` prefix → same id, final times, final note) instead of creating
      a duplicate; the cloud pull in `usePersonalSync` refreshes live rows in
      place (start/end/interruptions) instead of skipping them; the
      one-night-one-record guard covers everything else.
- [x] Tests: sleep suites green (79) — tsc / ESLint / unit 327 / e2e 9. Kotlin
      `:app:compileDebugKotlin` green. NOT yet on device.
- [ ] On device: sleep tonight, move/roll normally — next morning the entry
      should exist with the full night length and interruptions counted; check
      the web shows the same row (live backup worked mid-night); the banner
      shows once.

---

### Batch 14 — Cash flow forecast + Weekly review (s35/s36), widget redesign, time-picker fixes (2026-11-15)

- [x] **Time picker bugs (the clock)** —
      - the dial flipped from hours to minutes **mid-drag** (the pickers
        auto-advanced the mode on any hour change, including while the finger
      was still down — the drag then set minutes). The auto-advance now
        happens in the dial itself, only on a **tap** (no move): `ClockFace`
        tracks the touch-down point and advances to minutes on release when
        the finger barely moved; a drag keeps editing the hour the whole way.
      - **AM/PM flipped back to AM** (and every dial drag felt stuck) — the
        pickers took a fresh `Date` prop into the reset effect's deps, so each
        state change reset `hours24` to the original prop value. Deps are
        primitives now (both `TimePicker` and `DateTimePicker`).
- [x] **Widget ALARM cell shows the real upcoming alarm** —
      `AlarmManager.getNextAlarmClock()` read natively at every redraw
      (no permission, any clock app), falling back to the JS-pushed Meridian
      wake window, else `--`. Same-day alarms read `5:50 am`; other days get
      a weekday prefix (`Mon 5:50 am`). It refreshes with the 10-minute
      widget alarm instead of the last app push.
- [x] **Cash flow forecast (s35)** — new
      `modules/finance/screens/CashFlowForecastScreen.tsx` (+ pure math in
      `modules/finance/forecast.ts` + `financeFormat.ts`): 14/30/60-day range
      selector; projected end balance with **Safe / Tight / Short** pill
      (tight under ₹2,500 or 10 % of minimums); step chart of the running
      balance with the dashed minimum-balance line and red/mint markers for
      bills / incoming money; amber warning card when a lent receivable
      sliding late would break the minimum ("Ask for it by …"); timeline of
      card statements, unpaid fixed expenses & SIPs, lent receivables;
      assumptions card with an **editable everyday-spend** figure (persisted
      in AsyncStorage, resettable to the computed average).
      Avg daily spend excludes SIPs, rent and wallet loads; start = banks +
      wallets; minimum = account minimums (`getMinBalanceForAccount`).
- [x] **Weekly review (s36)** — new
      `modules/finance/screens/WeeklyReviewScreen.tsx` (+ pure math in
      `modules/finance/weeklyReview.ts`): Sunday→Saturday week, week
      selector (back only — the current week is the latest you can review),
      score ring (0–100) with change vs last week (symmetric scoring of both
      weeks), four scorecards (spend vs last week, sleep vs the 7h30 target,
      habit completion %/best streak, tasks done vs planned + urgent open),
      week-at-a-glance heat grid, auto-generated WINS and WATCH cards, and
      NEXT WEEK FOCUS items (top category cap, lent collection, bedtime,
      urgent tasks). **"Set as goals"** creates one high-priority task per
      focus item, due the Saturday closing next week (with the usual
      due-time reminder). Share button copies a text summary.
- [x] **Both linked from Finance** (two-up CASH FLOW / WEEKLY REVIEW cards
      under "This week") and the weekly review fires **Sunday 9 AM** as a
      local notification deep-linking to the screen; deep links registered
      in `App.tsx` and `RootNavigator.tsx`.
- [x] **Clock & Sleep widget redesign (spec applied)** — lane tracks are now
      6 dp, fully rounded, black at 16 %; bars 6 dp, rounded ends, **min
      2 dp** (a 30-second wake-up still draws); DEEP `#5A0012`, LIGHT
      `#FFC2CC`, AWAKE `#FFFFFF`; lane labels `#FFE3E8` at **9sp**; lane gap
      3 dp; **6 dp between block and stats row**; concave **8 dp tab
      fillet** carved as a black notch on the island tab; new **2 dp score
      line** under "Score …" (track black 18 %, fill `#1A0006`); bed/wake
      times, battery, alarm, temp all keep their slots.
- [x] Tests: +41 unit tests (forecast 16, weeklyReview 16, plus walk/label
      edges) — **327 unit green**, e2e **9/9**, tsc clean, ESLint 0 errors,
      Kotlin + layout resources compile green locally.
- [ ] On device: both new screens end-to-end (finance → insights row);
      the widget redesign (lanes, tab fillet, score line, alarm cell);
      the time picker (tap vs drag on the dial, AM/PM pill); Sunday
      notification (or schedule it via relaunch) deep-linking into Weekly
      review; Set as goals → tasks created.

---

### Batch 13 — pipeline annotations + realtime weather in the widget (2026-11-15, pushed as b817260)

> b817260 went out on `v4` after the local `:app:compileDebugKotlin` came back
> `BUILD SUCCESSFUL`. The cfe4b17 run had failed at `:app:compileReleaseKotlin`
> (`Sensor.TYPE_ACCELEROMETER_WAKEUP` does not exist) — that fix shipped in
> b817260 along with everything below. CI result for b817260 still to be
> confirmed on the Actions tab.

- [x] **The CI "1 error" annotation is gone** — the failing
      `expo-doctor` check ("app config fields that may not be synced in a
      non-CNG project") was caused by the `plugins` array in `app.json`
      (expo-location). The committed `android/` folder never prebuilds, and
      the manifest already carries the location permissions, so the config
      was dead — it is removed. `expo-doctor@1.21.8` is now a pinned
      devDependency (CI no longer downloads an unpinned one on the fly —
      the `npm warn` is gone too). **18/18 checks pass locally.**
      The `continue-on-error: true` on the Expo Doctor step is removed — it
      is a real gate now, like tsc and ESLint.
- [x] **The web deployment is out of the pipeline** — the
      `deploy-web` (Netlify, `meridian365.netlify.app`) job is deleted from
      `build-apk.yml` (the site stays live as-is, just not auto-updated).
      The workflow is renamed `Build & Deploy (APK + Web)` → `Build APK`.
      The web app code is untouched.
- [x] **The widget weather is realtime now** (Clock & Sleep 2×2):
      - the JS pushes the GPS fix (~1 km rounded) with every app open /
        foreground together with the fresh Open-Meteo reading —
        the widget now prefers the **fresher of** the JS reading and its own
        fetch, whichever is newer;
      - the widget itself re-reads Open-Meteo from the stored GPS fix on the
        existing 10-minute refresh alarm (throttled to one call per 20 min,
        5 s timeout, off the main thread, failure keeps the last reading) —
        so the temperature is live even when the app is closed for days;
      - the `24°` placeholder default can no longer reach SharedPreferences
        (only real fetches are stored).
- [ ] **On the device**: open the app once (lets the widget learn the GPS
      fix), then check the TEMP cell shows the current temperature — and
      keeps updating while the app stays closed.
- [ ] Confirm the GitHub run for this batch has **no red annotations**.

---

### Batch 12 (part 1) — the sleep tracker fix + device feedback (2026-11-14 / 2026-11-15, not yet on device)

> Everything below is committed to `v4` but NOT device-verified yet — install
> the new CI APK and confirm the list under **Batch 12 — on the device**.

- [x] **The `?` marks are gone (`CreditCardsScreen.tsx`)** — the file had
      corrupted (`U+FFFD`) bytes baked in: the `TOTAL DUE` rupee sign, the
      "Largest:" line separator and every card number slot showed `?`.
      All are proper `₹` / `·` / `••••` again. A repo-wide scan (mobile src,
      web src, android src) finds no `U+FFFD` anywhere else.
- [x] **Category icons are OxygenOS-style** — every expense/income category
      glyph is now from the flat solid MaterialCommunityIcons set (fuel:
      `gas-station`, dining: `silverware-fork-knife`, bills:
      `lightning-bolt`, …). The icon/color contract of `categoryMap.ts` is
      unchanged, so all call sites (Add transaction chips, transaction rows,
      category budgets) render the new set.
- [x] **The wallet-load card moved into Bank accounts** — the Finance screen
      no longer shows anything about wallet loads; the Bank accounts screen
      has a `PAYZAPP WALLET LOADS` row (loads this month + month-to-date
      total, opens the Payzapp loads screen). BANK / LENT / FIXED are now a
      single equal-width row on the Finance screen.
- [x] **The clock clock popup** — the time readout no longer swallows the
      dial: tapping the hour or the minute picks which unit moves (it turns
      red), and dragging the dial sets it. A plain tap on the dial sets the
      value under the finger (it never did before — the overlay ate the
      touch). Explicit **AM / PM** pills sit under the time.
- [x] **The sleep tracker now actually records with the screen off** — the
      accelerometer used before delivered zero samples in deep sleep. The
      service now asks for the **wake-up accelerometer** (`getDefaultSensor(TYPE_ACCELEROMETER, true)` —
      the same accelerometer in wake-up mode, API 21+) and only holds a partial wake
      lock when the device has no wake-up variant.
      *Root cause of "it's not tracking".*
- [x] **Last night's sleep is logged without opening the sleep screen** —
      the inferred session is auto-saved on every app boot and every
      foreground (`modules/sleep/autoSave.ts`), not only when the Sleep
      screen is open. Short nights and pending-gap nights are skipped;
      one night = one record (same `isSameNight` dedup as everywhere).
- [x] **Sleep-only 2x2 widget shows DEEP / LIGHT / AWAKE** — the REM pill is
      gone; three violet lanes (DEEP `#7E6CF0`, LIGHT `#B4A8FF`,
      AWAKE `#FF5B6A`) are drawn from the same motion timeline as the
      Clock + Sleep widget. Payload unchanged (stages were already pushed).
- [x] **"STILL FOR" counts up from seconds** — a 1 s tick shows `42s`, then
      `5m`, then `2h 15m` (was: minute resolution only, `—` for the first
      minute).
- [x] **The "Medium is best with the phone under a pillow…" hint under
      SENSITIVITY is gone.**
- [x] **ExpenseConfirmationScreen redesigned** — thermal-receipt printer
      choreography from the reference: paper emerges in 26 stepped frames
      over 2.6 s (jitter + haptic per step), LOGGED stamp slams at −3° at
      t≈3.0 s, mint LED + `RECEIPT READY`, red "Back to spends" button and
      "Add another" slide up at t≈3.3 s, tap the printer to reprint,
      reduced-motion safe. Amount / category / method come from the saved
      transaction.
- [x] Tests: `autoSave.test.ts` (4) — settled night logs once, in-progress
      night skipped, ambiguous gap waits, disabled tracker does nothing.
      Full suite green (tsc / ESLint / 285 unit / 9 e2e).

---

### Batch 11 — the widget redesign: the stage chart + the stats row (2026-11-13)

The Clock + Sleep widget rebuilt to the new mockup (the date and the clock
exactly as they were). Everything is scaled to the **2×2** cell.

- [x] **The SLEEP block** — the red `#E8002A` shape with the cut-out at the
      top left (the SLEEP caption sits in it) and the island on the right
      holding the **duration** and the **sleep score**.
- [x] **The stage chart** — 3 lanes: **DEEP** (a thick rounded bar in
      `#9E0020`), **LIGHT** (a thick rounded bar in `#FF3355`) and **AWAKE** (a
      dotted line at 40 % — black over the red — with the awake segments in
      `#9E0020`). The lane labels are on the left, the bed/wake times
      (`11:40p` / `5:30a`) under the chart.
- [x] **The stages come from the real motion timeline** — a new
      `sleepStages.ts`: a minute with sustained movement is **AWAKE**, a still
      run of ≥ 20 min is **DEEP**, the rest is **LIGHT** (+ tests).
- [x] **The sleep score (0–100)** — a new `sleepScore.ts`: the duration vs.
      the target (50 points), the deep-sleep share (30) and the wake-ups (20).
- [x] **The stats row — 3 slots**: **ALARM** (the next alarm, red; a grey
      `--` when there is none), **BATT** (the battery %, white) and **TEMP**
      (the temperature, white), split by 1 dp `#2A2A2A` dividers.
- [x] **The temperature** — Open-Meteo + the GPS. The location permission is
      now in the **committed** `AndroidManifest.xml` (the CI builds that file
      as it is — it does not run `expo prebuild` — which is why the weather
      never worked before). The reading is cached for **4 hours**.
- [x] **The widget redraws every 10 minutes** (so the battery % and the
      temperature stay fresh); the clock itself ticks on its own.
- [x] **Meridian pushes the sleep data to KWGT** — a new native bridge sends
      the payload as the broadcast `com.meridian.sleep.WIDGET_DATA` (the extra
      `data`), so a KWGT preset can show the same night.

#### The KWGT formulas (every value, bar and label)

| Element | Formula |
|---|---|
| **Date** | `[size=30][color=#8A8A8A]$df(EEE)$[/color][size=30][color=#E8002A] $df(d)$[/color][size=30][color=#FFFFFF] $df(MMM)$[/color]` |
| **Clock** | `[size=56][color=#E8002A]$df(hh)$[/color][size=56][color=#FFFFFF]:$df(mm)$[/color][size=28][color=#8A8A8A]$df(ss) $df(a)$[/color]` |
| **Duration** | `[size=26][color=#0B0B0B]$var(sleep_dur)$[/color]` |
| **Score** | `[size=15][color=#0B0B0B]Score $var(sleep_score)$[/color]` |
| **Lane labels** | `[size=13][color=#0B0B0B]DEEP[/color]` · `LIGHT` · `AWAKE` |
| **Deep bar** (shape) | `x="$var(track_x)$ + $var(deep1_start)$ * $var(track_w)$"` · `w="$var(deep1_len)$ * $var(track_w)$"` · `h="12"` · `r="6"` · `bg="#9E0020"` |
| **Light bar** (shape) | the same maths, `bg="#FF3355"` |
| **Awake track** (shape) | `h="2"` · `bg="#66000000"` (black at 40 % over the red) |
| **Awake segment** (shape) | `bg="#9E0020"`, the same x/w maths |
| **Bed / wake** | `[size=16][color=#0B0B0B]$var(bed_time)$[/color]` (left) · `[size=16][color=#0B0B0B]$var(wake_time)$[/color]` (right) |
| **ALARM** (the system alarm) | `[size=16][b]$if(si(alarmon) = 1, [color=#E8002A]$df("h:mm a", si(alarmd))$[color], [color=#8A8A8A]--[color])$[/size]` |
| **ALARM** (the app's own smart alarm) | `[size=16][b]$if($var(alarm_time)$ != '', [color=#E8002A]$var(alarm_time)$[color], [color=#8A8A8A]--[color])$[/size]` |
| **BATT** | `[size=32][color=#FFFFFF]$bi(level)$%[/color]` |
| **TEMP** | `[size=32][color=#FFFFFF]$wi(temp)$[/color]` |
| **Stat labels** | `[size=18][color=#8A8A8A][ls=1]ALARM[/ls][/color]` · `BATT` · `TEMP` |
| **Dividers** | shape `w="1"` `h="56"` `bg="#2A2A2A"` |
| **The data from Meridian** | `$br(com.meridian.sleep.WIDGET_DATA)$` → the JSON extra `data` (the duration, the score, the bed/wake, the stage bars) |

**The variable contract:** `sleep_dur`, `sleep_score`, `bed_time`, `wake_time`,
`alarm_time`, `track_x`, `track_w` and per segment `deep1_start/deep1_len`,
`deep2_start/deep2_len`, `light1_start/light1_len`, `light2_start/light2_len`,
`awake1_start/awake1_len` — each `_start`/`_len` as a **0…1 fraction of the
night** ✓.

---

### Batch 10 — shipped (CI run #97 green, 2026-11-13)

- [x] **Tapping the Clock & Sleep widget opens the phone's OWN clock app**
      instead of Meridian. The lookup is explicit and reliable: the known
      clock packages (`com.android.deskclock` — the one OnePlus ships —
      `com.oneplus.deskclock`, `com.google.android.deskclock`, …) via their
      launcher intent, then any launcher activity whose package looks like a
      clock, then the `clock://` scheme. When the phone has no clock app the
      tap falls back to Meridian's sleep screen, so it is never dead.
- [x] **The whole widget is one target** (the red bar included) — tapping
      anywhere on it opens the device's clock.
- [x] The manifest gained the `<queries>` entries (the launcher activities
      and the known clock packages) that Android 11+ package visibility needs.
- [x] **Fixed after the first attempt** (the tap did nothing): the implicit
      `clock://` resolution was replaced by an **explicit** lookup — the known
      clock packages via their launcher intent → any launcher activity whose
      package looks like a clock → the `clock://` scheme. The result is cached.
      (The red bar had also been swallowing the tap — it opened Meridian.)

---

### Batch 9 — shipped (CI run #95 green, 2026-11-13)

- [x] **The hours are red** — the Clock + Sleep clock is now two live
      `TextClock`s: the **hours (`hh`) in the OnePlus red**, the **minutes
      (`mm`) in white**, a static `:` between them, then the seconds and the
      AM/PM. The time shrank **26 sp → 23 sp**, the date grew **10 sp → 11 sp**.
- [x] **The SLEEP caption moved into the red bar's cut-out** (the top-left
      notch the pill's shape leaves) — it sits on the black shell next to the
      duration island; the island narrowed 68 → 62 dp to make room and the
      freed row became the gap below the bar (10 → 24 dp).
- [x] **The sleep tracker starts again at night** — two real bugs:
      - the committed manifest only had `SCHEDULE_EXACT_ALARM`, which **Android
        13+ does not grant by default** → the exact alarm threw and the
        inexact fallback could be delayed for hours. **`USE_EXACT_ALARM`** is
        now declared (granted automatically).
      - when the background foreground-service start was refused, the retry
        armed the alarm for **tomorrow** → the whole night was lost. It now
        **retries every 10 minutes** until the window closes, and a start that
        fires before the window opens retries instead of skipping the night.
      - plus a self-heal in the app: inside the night window the sleep screen
        restarts the tracker if the service died (at most once a minute).

---

### Batch 12 (part 2) — on the device

- [ ] Install the new APK, then sleep with the phone on the mattress
      tonight — check in the morning that the **sleep entry exists** without
      opening the sleep screen (check the widget too: duration + stage bars).
- [ ] **Sleep-only widget** shows the three stage lanes.
- [ ] **"STILL FOR"** counts up from seconds while tracking.
- [ ] **Clock**: tap the hour or the minute, drag the hand, tap the
      `AM` / `PM` pills.
- [ ] **Credit cards**: the `TOTAL DUE` amount, the `Largest:` line and the
      stack cards show `₹` / `••••` — no `?` anywhere.
- [ ] **Finance screen**: exactly BANK / LENT / FIXED in one row; nothing
      about wallet loads; wallet loads appear inside **Bank accounts**.
- [ ] **Add transaction** screen: categories show the flat solid glyphs.

---

### Batch 8 — shipped (CI run #94 green, 2026-11-12)

- [x] **The ribbon is gone — the dotted timeline is back** (and smaller: the
      dots 2 dp, the REM bars 2.5 dp in the dark ink, stacked at 6 / 9.5 dp).
- [x] **The date and the time are centred**, and the day digits are coloured:
      the **first digit of a double-digit day is OnePlus red**, the second
      **white**, a single-digit day **white**. The date is written by the
      provider (a `SpannableString`) with a **midnight refresh** so it rolls
      over on its own.
- [x] **AM/PM on the clock** — its own `TextClock` (`format="a"`), so it
      follows the 12/24-hour system setting.
- [x] **The red bar is smaller** with a small (10 dp) gap underneath it.
- [x] **The Stats widget's tasks card** — the card that showed "TASKS LEFT 2"
      now shows the count plus the **nearest 2 open tasks** (ascending by date,
      the overdue ones first), each with a **circle to tick it off**. Tapping
      the circle deep-links to `meridian://task-complete/<id>` → the app marks
      the task done, toasts and goes back; tapping the name opens the task.
- [x] **The tasks card dwells ~6 s** (it sits in the flipper twice) while
      every other card keeps its 3 s.
- [x] **The weather card is gone from the home screen** — along with the
      `expo-location` plugin and the location permissions in `app.json`.
      *Root cause of "the weather never worked": the CI builds the committed
      `AndroidManifest.xml` (it does **not** run `expo prebuild`), and that
      manifest never had `ACCESS_FINE_LOCATION` — so the GPS was refused.*

---

### Batch 7 — shipped (CI run #92 green, 2026-11-12)

- [x] **The time picker is a round clock** — a 256 dp OnePlus dial with the 12
      numbers, a white hour hand and a red minute hand. **Drag or tap** to set
      the value: the **hour** first, then the **minutes**. The centre shows the
      whole time (the unit being edited is red) with a tappable AM/PM pill.
      **Every minute** — the old 5-minute steps are gone.
- [x] **The pickers use the OnePlus OxygenOS palette** — black card, white
      type, the OnePlus red `#EB0028` as the single accent. New
      `shared/theme/oneplus.ts`.
- [x] **The calendar opens as a centred popup in that palette** — the selected
      day in red, today ringed in red, the month/year/month drill-down and the
      `YYYY-MM-DD` input kept.
- [x] **The date + time picker is one popup with two tabs** — `DATE` (the
      calendar) and `TIME` (the round clock), one **Apply** button.
- [x] **All three pickers are shared** → the change lands on **19 screens**
      at once (no screen changes, the props are unchanged).
- [x] **The red sleep bar gets a bold night ribbon** — a white bar spanning
      the whole night (bedtime → wake time) with the two REM windows **cut
      out of it in the OnePlus red**, so they read as gaps. The thin dotted
      line is gone.
- [x] **Tests:** `shared/components/__tests__/clockMath.test.ts` (14) — the
      angle ⇄ hour/minute maths.

---

### Batch 6 — the widget cleanup (2026-11-12)

- [x] **The vertical "2 WAKES" label is gone** from the Clock + Sleep widget.
- [x] **The battery is gone** — no icon, no percentage (the `widget_battery`
      drawable and the `BatteryManager` read were removed with it).
- [x] **The weather is gone from the widget** — it "wasn't working", so the
      Clock + Sleep widget is now purely the clock + the last night. The
      weather payload fields are gone from the widget bridge too. **The
      home-screen weather card stays** (it is a separate surface).
- [x] **The Stats widget colours are reversed** — the small labels are now
      **white** and the big numbers are the OnePlus **red `#EB0028`** (the
      direction is carried by the `+`/`-` sign and by "NET LENT" / "NET
      DEBIT"). The carousel animation is untouched.

---

### Batch 5 — shipped (CI run #89 green, 2026-11-12)

- [x] **The weather refreshes** — the reading is reused for **3 hours** and is
      refreshed **every time the app is opened** (and every time it comes back
      to the foreground) → the widget shows the newest reading.
      → `services/weather.ts` (`FRESH_MS` = 3 h), `App.tsx` (`refreshWeather()`),
      the home card refreshes on focus.
- [x] **No duplicate sleep records** — one **night** = one record. A shared
      `isSameNight()` helper (the ranges overlap, or they start less than 60
      minutes apart) is used in `addEntry`, in the local cleanup when the
      store hydrates, in the cloud pull and on the web.
      → `modules/sleep/sleepNights.ts` (+ `web/src/lib/sleepNights.ts`),
      migration `0051_sleep_dedup.sql` (clears the rows already stored).
- [x] **Deleting a sleep record asks first** — the dashboard's edit modal now
      shows a confirmation (the history screen and the web already did).
- [x] **The Clock + Sleep widget is neat and justified** — the date and the
      time are flush left, the weather and the **battery** flush right, the
      seconds sit on the time's baseline, one font family for every number.
      The **battery icon** is the Android 12+ pill shape (a grey outline with
      the OnePlus red fill showing the real level) next to the percentage.
- [x] **The wake-ups stand vertically above the REM bars** in the Clock + Sleep
      widget — a small rotated label (`2 WAKES`), hidden when there are none.
- [x] **The Stats widget labels are OnePlus red** (the values stay white, the
      animation is untouched).

---

### Batch 4 — the device feedback (2026-11-12)

- [x] **The sleep tracker is NIGHT ONLY** — it only runs inside the night
      window (21:30 → 09:30 by default). During the day the service does not
      run at all: **no "Sleep tracking" notification**, no sensor, no battery
      drain. The user-facing feedback is the **notch banner** ("😴 Sleep
      tracking on"), and it only appears when the tracking actually starts —
      at 21:30.
      → `SleepMotionScheduler.kt` (new: the window maths + the exact alarm that
      opens the window), the gate in `SleepMotionService` / `SleepMotionModule`
      / `SleepMotionBootReceiver`, `ACTION_START` in `SleepMotionAlarmReceiver`,
      the app re-arms the tracker on every open (`App.tsx`).
- [x] **The location no longer takes 3+ minutes** — the order is now
      *last known position (instant) → a fresh fix with a 10 s timeout → the
      position cached 30 minutes ago*. The network call has an 8 s timeout too.
      The widget is painted with the cached weather right away and refreshed in
      the background, so a slow GPS can never hold the widget up.
      → `services/weather.ts`, `services/sleepWidget.ts`.
- [x] **The red sleep bar fills the widget** — the pill is now
      `layout_weight="1"` (it grows into the free space, so there is no empty
      gap below it), the island is bigger (68×23dp) and the timeline bars
      (REM 1, REM 2, dots) are **stacked instead of overlapping**.
- [x] **The date carries the month** ("Thu 12 Nov") and the clock uses the
      OnePlus (system) font at medium weight with tight letter spacing.
- [x] **All the widgets are fixed 2×2** (`targetCellWidth/Height=2`,
      `resizeMode="none"`) and **nothing overlaps**.
- [x] **The Stats widget follows the OxygenOS palette too** — the black shell,
      white values, muted labels and the OnePlus red for the negative numbers.
      **The carousel animation is exactly as it was.**

---

### Batch 3 (part 1) — shipped (CI run #85 green, 2026-11-12)

- [x] **Keep in touch (people)** — a per-person cadence list (Weekly / Monthly /
      45 days / Custom N days), a **daily 10:00 AM digest** notification, the
      More-menu + drawer entry. A new person becomes due after one full interval.
      → `modules/people/` (cadence maths + store + sync + screen), migration
      `0049_people.sql`, `schedulePeopleDigest()` in the notification service.
- [x] **Weather (GPS + Open-Meteo)** — free, no API key. The live temperature in
      the **top-right of the Clock & Sleep widget** and a **home-screen card**.
      → `services/weather.ts` (+ `expo-location`), the widget payload gained the
      weather fields, `widget_sun`/`widget_rain` drawables.
- [x] **OxygenOS widget restyle** — the two sleep widgets in OnePlus
      red/white/black (#EB0028). The **animated Stats carousel stays unchanged**.
      → `values/widget_colors.xml`, the shell/pill/cloud drawables, both layouts.
- [x] **HP Pay wallet + the fuel payment mode** — "HP Pay" is a standard wallet
      (mobile + web) and the fuel form asks how the fill was paid; a fill paid
      from HP Pay moves the wallet balance (add / edit / delete).
- [x] **The fuel edit inconsistency is fixed** — a fuel fill and its
      `fuel_purchase` transaction are now linked by `linked_fuel_fill_id`
      (the old date+amount match broke as soon as one was edited) and the sync
      runs both ways: editing the transaction moves the fill (and the price per
      liter is recomputed), deleting one deletes the other.
- [x] **CI:** the migration step now runs `supabase db push --include-all
      --remote --yes` — the runner has no terminal, so the interactive
      confirmation aborted the job as soon as there was something to apply.

---

### Batch 3 (part 2) — on the device

- [ ] Install the new APK (`apk-release` from run #89) — `expo-location` is a
      **new native module**, so an OTA update cannot add it.
- [ ] Check: the widget in the OxygenOS palette with the weather in the top
      right, the home weather card, the Keep in Touch list + the 10 AM digest,
      and the HP Pay fuel flow.
- [ ] Check the batch-4 fixes: **no "Sleep tracking" notification during the
      day** (the tracker only runs 21:30 → 09:30), the weather appears
      **instantly** (no 3-minute wait), the red bar fills the widget, the date
      shows the month, and all the widgets are 2×2 without overlaps.
- [ ] Check the batch-5 fixes: the weather **refreshes when the app is opened**,
      the sleep list has **no duplicates** (and the duplicates that were there
      are gone), deleting a sleep record **asks first**, the clock is
      **justified** with the **battery** under the weather, the **wake-ups
      stand vertically** above the bars, and the Stats labels are **red**.

---

### Batch 2 (part 1) — done (shipped in build #82, verified on device)

- [x] **Wallets are their own section** in the Balance Summary (mobile + web) and
      live in the same section as the bank accounts on the Bank Accounts screen
      (mobile + web). Wallet balances count towards the liquid balance **and**
      the net worth.
- [x] **Shared wallet editor** (`WalletBalanceEditor`) used by both mobile screens.
- [x] **Drawer cleanup** — Habits / Finance / Garage / Tasks / Wealth removed
      from the drawer (they are in the bottom tab bar).
- [x] **Sleep screen re-layout** — "LAST NIGHT" on top, the automatic tracking
      card next, "Going to bed" below it, a compact history with a
      **View all (n)** button and a new **All Sleep Logs** page.
- [x] **One-tap "Log last night"** (the habit-style action for the previous
      night only, using the user's own 7-night average and a 7:00 AM wake time).
- [x] **Notch-style sleep notification** — the detected night shows as a brief
      heads-up banner (`sleep-detected` channel, silent, `setTimeoutAfter`).
- [x] **Pillow-friendly motion detection** — the native tracker counts the
      *sustained* movement seconds of every minute, so a bump under the pillow
      is not a wake-up. **Medium sensitivity is the right setting for a phone
      under a pillow.**
- [x] **Interruption rules** — a gap of up to 5 min is a normal interruption
      (a quick phone check), a gap of 5–10 min is asked about in the morning
      ("long interruption or did your sleep end there?" + how long were you
      up), a gap of more than 10 min ends the night there.
- [x] **5-star rating** for the last night.
- [x] **Widgets** — the four quick-action widgets (Add Expense / Add Fuel /
      Add Task / Bedtime) are gone; every widget is 2x2. The **Clock & Sleep**
      widget is hardened and a new **sleep-only 2x2** widget shows the compact
      last night and refreshes every day at **9:00 AM**.
- [x] **"Enable morning auto-detect" removed** — the usage-access auto-detect
      (and its native module + permission) is deleted; the accelerometer
      tracker does the job.
- [x] **Live "STILL FOR"** — the tracker status is polled every 5 s (the sensor
      period) and the readout uses the native `stillSince` timestamp.
- [x] **The widget error is fixed** — Android only allows the view classes
      annotated with `@RemoteViews.RemoteView` inside a widget layout, so the
      plain `<View>` spacers broke both sleep widgets ("An error occurred when
      loading widget").
- [x] **The card bill stays paid** — the web "Pay bill" never rolled the due
      date, and a cloud write that hit no row was dropped silently. Both fixed
      (plus the 31st-billing-day clamp and the persist-key migration).

---

### Batch 2 (part 2) — verified on device (2026-11-12, build #82)

- [x] The **Clock & Sleep** and the **sleep-only** widget load again.
- [x] The **green sleep bar** fits the 2x2 cell (26dp pill, 54dp island) and
      the REM timeline sits at the bottom of the pill.
- [x] The **"Tracking your sleep"** notification is quiet and dismissible; the
      tracking feedback is a brief, soundless heads-up banner in the notch area.
- [x] The **card bill** stays paid after an app update.

---

### 📝 Noted for later (not implemented)

- [ ] **The whole app UI in the OnePlus OxygenOS theme** (red / white / black)
      and the **Roboto** font everywhere. The theme is already black/white
      ("Glass Noir") in `shared/theme/tracend.ts` — this is a token-level
      pass over the shared components, not a rewrite.
- [ ] **The logo in the OnePlus OxygenOS style** (a geometric white "M" on the
      OnePlus red over black, replacing the current crystal "M").

---

# Feature log (numbered sections, in order)

## 1. ✅ Nutrition Trend — Month Selector

**Problem:** The nutrition trend graph only shows 7D and the current month (30D).
Last month's data is invisible.

**Files:** `mobile/src/modules/meals/screens/MealLoggerScreen.tsx`

**Changes:**
- Add `graphMonth` state (`YYYY-MM`, defaults to current month).
- In month mode, show `‹ Jun 2026 ›` arrows to navigate months + a label.
- `monthOverview` becomes a function of `graphMonth` — builds days from the 1st to
  the last day of that month. Current month caps at today; past months show full month.
- Derive navigable months from existing `entries`.
- Added a month picker bottom sheet (tap the month label).

---

## 2. ✅ Quick Meals (from Recipes Library)

**Problem:** Every meal must be typed manually or photo-analyzed. No one-tap presets.

**Plan:**
- Sourced from the **Recipes Library** (`usePersonalStore.recipes`) instead of a
  separate saved-meals concept.
- `QuickMealsScreen` lists recipes — tap → confirmation modal with meal type
  picker, editable macros (cal/protein/carbs/fat), and optional "Estimate macros
  with AI" button.
- Entry point: "Quick Meals" tile in the LOG MEAL bottom sheet.

**Files:**
- `mobile/src/modules/meals/screens/QuickMealsScreen.tsx` (new)
- `mobile/src/modules/meals/screens/MealLoggerScreen.tsx`
- `mobile/src/navigation/RootNavigator.tsx`

---

## 3. ✅ Meal Chat — Add/Delete/Modify with Confirmation

**Problem:** No way to tell the AI to change existing logged meals.

**Plan:**
- New `MealChatScreen` with chat UI + quick prompts + proposed changes card.
- Edge Function `ai-meal-log` extended with `manageMode` — receives today's full
  log context + user request, returns structured `proposedChanges` (add/delete/modify).
- Show a **review card** with all proposed changes. **Confirm** applies all via
  store (addEntry/editEntry/deleteEntry); Discard cancels.
- Entry point: "Meal Chat" tile in the LOG MEAL bottom sheet.

**Files:**
- `supabase/functions/ai-meal-log/index.ts` (manage mode added, deployed)
- `mobile/src/services/aiServices.ts` (analyzeMealManage)
- `mobile/src/modules/meals/screens/MealChatScreen.tsx` (new)
- `mobile/src/modules/meals/screens/MealLoggerScreen.tsx`

---

## 4. ✅ Net Worth + Loans Card in Wealth

**Problem:** Wealth shows only portfolio value; loans exist in the store but are
invisible. Net worth (investments − loans) is not shown.

**Plan:**
- **Net Worth** added as the 4th meta row item in the hero card.
- **Loans card** below the hero: each loan as a row (name + amount + edit/delete),
  with total-loans and net worth summary.
- `LoansManagerScreen` (new) for add/edit/delete loans.
- Registered in `InvestmentsStackParamList` + navigator.

**Files:**
- `mobile/src/modules/equity/screens/InvestmentsDashboardScreen.tsx`
- `mobile/src/modules/equity/screens/LoansManagerScreen.tsx` (new)
- `mobile/src/navigation/RootNavigator.tsx`

---

## 5. ✅ Habit Tracker

> **Shipped** (see §9 and §25): the habits module lives in `mobile/src/modules/habits/`
> with `habit_logs` (migration 0038) and a web mirror. The design below is kept
> as the original plan.

**Problem:** No habit tracking (daily streaks, consistency) — useful for building
healthy routines that complement the diet/exercise plan.

**Design:** Glassy dark card UI (white/black glass, same colour coding as the
rest of the app).

**Screens:**
- `HabitsDashboardScreen` — list of habits with today's checkboxes, weekly
  streak view, and a summary card at top (total streaks, completion rate).
- `AddEditHabitScreen` — name, frequency (daily/weekly), optional reminder time,
  optional linked meal type (e.g. "Take protein shake" → auto-log a quick meal).
- Each habit: `id`, `name`, `frequency`, `reminderTime`, `linkedMealId`,
  `createdAt`.
- Check-ins: `habit_logs` table (date, habit_id, completed bool).
- Glass card design: semi-transparent dark surface with subtle border, accent
  colour for the streak indicator, white text for the habit name.

**Data:**
- Local store (zustand persisted) + optional Supabase sync via `habit_logs` table.
- No new migration needed initially — store locally only.

**Files:**
- `mobile/src/modules/habits/` (new module)
- `mobile/src/modules/habits/store.ts`
- `mobile/src/modules/habits/screens/HabitsDashboardScreen.tsx`
- `mobile/src/modules/habits/screens/AddEditHabitScreen.tsx`
- `mobile/src/navigation/RootNavigator.tsx` (add to MoreStack)

---

## 6. ✅ Sidebar + MoreMenu Polish

- Sidebar trigger visible on all 4 tab home screens (not on MoreStack).
- Hydration-aware gating: no 5s delay on app launch.
- Gradient trigger pill with indigo→teal glow.
- MoreMenu sections now have staggered fade/slide entrance animation on focus.
- Redundant "Cloud Synced" / "Sync Now" tiles removed (card covers them).
- Section label renamed to "ACCOUNT" with just Sign In / Logout grid.

---

## 7. ✅ Sync Hardening

- `FIELD_ALIASES` extended to cover ALL enqueued entities (loans, notes, goals,
  recipes, diet_plans, fuel_fills, maintenance_logs, vehicles, meal_logs,
  weight_logs, career_events, weekly_diary).
- `ON_CONFLICT_TARGET` per-entity for vehicles (user_id+name) and user_settings
  (user_id).
- `expected_incomes.id` migrated from UUID to TEXT (migration 0032).
- `category_budgets` table repair migration (0033 — table was missing).
- Edge function `ai-meal-log` deployed with manage mode.

---

## 8. ✅ Sleep Tracker (v4)

- **Startup crash fix (regression from 2370e6a):** `DrawerMenu` used
  `useNavigationState` outside any navigator — throws in React Navigation v7.
  Extracted shared `navigationRef` (`src/navigation/navigationRef.ts`); DrawerMenu
  now subscribes via `navigationRef.addListener('state')` with poll fallback.
  App.tsx re-exports the shared ref.
- **Schema:** migration `0037_sleep_logs.sql` — sleep_logs (start/end timestamptz,
  quality 1–5, interruptions, source manual/auto) + RLS + realtime publication.
- **Mobile module** (`src/modules/sleep/`): Zustand store (weightStore pattern,
  offline-first via sync queue; reminderTime local-only), Dashboard with one-tap
  bed/wake session (survives app kill via AsyncStorage), manual log/edit modal
  with strict time parsing (rejects rolled-over dates like Feb 31), 7-night
  duration chart, AI insight card, bedtime reminder quick-select (10:30/11/11:30
  PM + Off), `sleep-reminders` notification channel, wired into MoreStack +
  MoreMenu + deep links.
- **Usage-access auto-detect (Digital Wellbeing-style):** native
  `SleepDetectModule` (Kotlin, UsageStatsManager — passive query on screen open,
  zero battery) + `PACKAGE_USAGE_STATS` manifest permission + guarded JS bridge
  (never throws; hides card when unavailable). Morning "Detected last night"
  card with Save/Dismiss.
- **AI:** `ai-sleep-insight` edge function (Groq gpt-oss-120b, 20/day limit,
  caller-supplied nights, no medical advice) + mobile + web UI.
- **Web mirror:** `/sleep` page (TrendLine chart, CRUD table, AI insight),
  sidebar/topbar/AppShell routes, realtime sync via existing all-tables channel.
- **Tests:** mobile 40/40 (store CRUD, duration helpers, strict date parsing,
  detect-wrapper graceful degradation, app-boot e2e); web 17/17 + build green.

---

## 9. Habit Tracker + New Home + Career Goals (v4)

- **New primary Home tab** (`src/modules/home/screens/MainHomeScreen.tsx`):
  daily quote (deterministic IST day rotation), habit progress bar + quick
  tick dots with streak badges, 2 stress-release techniques (left-nostril &
  belly breathing), 6 growth principles. Finance dashboard is now the second
  tab ("Finance"); Home is first in tab bar + drawer.
- **Sidebar fix (regression):** hamburger trigger no longer depends on
  navigation-state listener timing at cold start. Each tab dashboard renders
  its own `DrawerTrigger` (shared component) → deterministic visibility.
  DrawerMenu keeps the left-edge swipe strip; active-route tracking now maps
  MainHome/FinanceHome separately.
- **Habit Tracker module** (`src/modules/habits/`): 10 canonical habits
  (sleep 6–7h, cook meals, fruit, no junk, 3L water, sleep by 11, chia seeds,
  learn 1 topic, read 1 page, plan tomorrow), Notion-style tick boxes, daily
  completion %, 10-segment progress blocks, per-habit streaks (streak badge at 3+),
  monthly overview grid (day columns × habit rows) with month average and
  month navigation. Offline-first store (one row per day, deterministic ids,
  upsert on user_id+log_date) via central sync queue.
- **Schema:** migration `0038_habit_logs.sql` → habit_logs (user_id, log_date
  IST day, habits JSON, notes) UNIQUE(user_id, log_date) + RLS + realtime.
- **Career Goals screen** (`src/modules/habits/screens/CareerGoalsScreen.tsx`):
  2025–2031 roadmap timeline (net worth ₹80.7K → ₹12L, equity/MF portfolio
  targets per year, Project 2029 Phase M, Project Green 2 acres, Mission
  Hometown Base) with focus-year banner.
- **9 AM morning brief notification:** next 7 days scheduled in the
  `morning-brief` channel · today's quote + habits nudge, deep-links to Home.
- **Drawer:** new entries: Habit Tracker, Sleep Tracker, Career Goals;
  Home + Finance both in the primary row.
- **Web mirror:** `/habits` (tick boxes + monthly grid) and `/career/goals`
  pages, HomePage hero (quote + habit progress + stress + principles), habit
  hooks (upsert on user_id,log_date), sidebar entries, realtime auto-covers
  habit_logs via the schema-wide channel.
- **IST day math fixed:** istDayKey/dayOfYearIST now use pure UTC+5:30 offset
  math (correct from any runtime timezone · device or CI runner).
- **Tests:** mobile 70/70 (habits utils, store toggle semantics, dailyContent
  determinism, boot e2e); web 17/17, lint/typecheck/build green.

---

## 10. Home v2 + Telos Sidebar + Apple Notes + Web Ship-List (v4)

- **Home screen v2:** sleep info card (last night + 7-night avg + nights
  count, deep-links to Sleep Tracker), AI finance commentary card
  (Groq `ai-finance-comment` edge fn · 20/day cap, caller-supplied month
  spend context incl. category breakdown, top day, biggest txn, last-month
  delta; 6h client cache + manual refresh), growth principles now an
  auto-rotating side-by-side carousel (5s, fade+slide, dot indicators),
  stress techniques side-by-side.
- **Sidebar redesign (Telos-inspired):** warm aurora gradient panel, habit
  progress ring in header (% of 10 habits today), "bricks of progress" strip
  ("build your city, one brick at a time"), SPACES/TOOLBELT/SYSTEM sections,
  per-row gradient accent bars, footer brand bar.
- **Apple-Notes-style Notes (mobile + web):** folders view (All iCloud /
  custom / Notes / Recently Deleted with counts), pinned notes float to top,
  full-screen editor with autosave on back (no Save button), live search,
  move-to-folder, Recently Deleted with Recover / Delete forever,
  long-press folder rename. Migration 0039 adds notes.folder/pinned/deleted_at.
- **Web ship-list (20 items):** custom 404, per-page meta title/description/
  OG/Twitter via SEO component + canonical, favicon set + apple-touch-icon,
  robots.txt (auth content noindex, public pages allowed), sitemap.xml,
  Open Graph image (SVG), cookie banner (no tracking cookies policy),
  privacy-safe local analytics (localStorage page-view counter), sticky
  mobile CTA (post-login hidden), Thank You page, Privacy Policy, Terms,
  Contact page (validated form + mailto, no backend endpoint), mobile
  breakpoints (sidebar hidden < lg, responsive paddings), loading states
  (Skeletons) + form error states throughout.
- **Verification:** mobile 70/70 tests, tsc clean, eslint 0 errors; web
  typecheck/lint/17 tests/build green; migrations 0038+0039 pushed;
  ai-finance-comment deployed.

---

## 11. Rework + Sidebar + Notification Dupes + Fixed Expenses 2027 + Share Sheet + Receive Flow (v4)

> **Status:** 11b–11h shipped in `e5ee575`. 11a shipped too —
> `docs/db-schema.md` 0044 entry, offers store tests, equity NaN-guard +
> loans ± adjust tests (`modules/equity/__tests__/store.test.ts`) and
> fixed-expense seed-v4 tests (`modules/finance/__tests__/seedV4.test.ts`).

### 11a. Rework the last 11 commits (2026-10-17) properly
- **PLAN.md backfill:** document the 11 shipped commits (offers module
  mobile + web mirror + `0043_offers.sql`, equity NaN-guards +
  `0044_holdings_missing_sync_count.sql`, loans ± adjust, drawer trim to
  meals/sleep/buylist/notes/offers, dinner slot 21:30→20:30) as feature-log
  entries — currently PLAN.md ends at §10 with none of them.
- **docs/db-schema.md:** add `missing_sync_count` (0044) — holdings.sync
  ops that returned "not found" get counted so silent sync drops surface
  in UI; also verify the offers table block matches 0043 exactly.
- **Missing tests:** offers module (store create/delete + FIELD_ALIASES
  sync-queue mapping + expiry reminder refresh), equity NaN guards
  (malformed price rows must not NaN the dashboard), loans ± adjust math,
  fixed-expense seed v4 (see 11d).
- **`transactions` spine check:** offers are non-spend annotations (no
  transactions write) — document that decision in ARCHITECTURE.md.

### 11b. Sidebar (drawer) redesign — direction TBD, options
- Current: Telos-style aurora panel, habit ring header, bricks strip,
  5 tool rows + Settings/Logout — **no primary tabs in the drawer at all**
  (ACTIVE_MAP exists but Home/Finance/Garage/Tasks/Wealth are missing).
- Option A (recommended): fold.money/web-Sidebar style flat nav — all
  modules in one list (Home, Finance, Garage, Tasks, Wealth, Meals, Sleep,
  Career, Diary, Buy List, Offers, Notes) + Settings/Logout footer, active
  pill, no gradient bricks. Matches the web AppShell 1:1.
- Option B: keep Telos aurora shell but add a SPACES section with the 5
  primary tabs above TOOLBELT.
- Decision needed from user before implementing.

### 11c. Notifications pop twice 5–7 min apart
- **Root-cause analysis:** system reminder fires at slot time
  (e.g. "Breakfast Time" 9:00) AND `dietNotifications.
  checkMealReminderNotifications` adds an in-app "Missed Breakfast" at
  slot+5 min (9:00→9:05, 14:15→14:20, 18:30→18:35, 20:30→20:35) — the
  5-minute offset matches the reported 5–7 min gap exactly.
- **Fixes:**
  1. Gate the missed-meal nudge behind the new meal-reminder toggle (11e)
     and push its threshold from slot+5 → slot+45 min so it can never
     feel like a duplicate pop of the scheduled reminder.
  2. `scheduleAllReminders`: add a 45s single-flight cooldown (skip if a
     run completed <45s ago) in addition to the `isScheduling` guard.
  3. Add `dedupKey` to every `scheduleLocal` call that lacks one
     (card 2d/due/overdue×4/AMC×3, fixed-expense dues, receivables,
     wallet, buy/grocery lists) so any re-run can't stack copies.
  4. Drop redundant mount-time triggers: remove `scheduleAllReminders()`
     from FinanceHomeScreen + TasksDashboardScreen mounts and
     `scheduleMealReminders()` from MealLoggerScreen focus — keep App.tsx
     boot + explicit change points (task add/edit/delete, sleep reminder
     change, meal toggle change).
  5. Unify `MEAL_SLOTS` into one shared constant (export from
     notificationService, import in dietNotifications) to end the
     keep-in-sync comment drift.

### 11d. Fixed expenses — 2027 changes (one-time seed v4, `seedFixedExpenseFixesV4`)
- Keep: Rent ₹10,400 (1st), Electricity Bill ₹500 (1st), Parag Parikh
  Flexi Cap (1st, amount unchanged).
- Change effective 2027-01-01: HDFC Mid Cap → ₹500 and HDFC Small Cap →
  ₹500 (amounts stored in paise = 50000). Implemented as an
  effective-dated boot rule: seed writes a pending rule
  (`meridian-fixed-expense-schedule-v4` in AsyncStorage with
  effective_date=2027-01-01); on every app boot, if today ≥ effective date
  and the rule is pending, set the scheduled amounts + clear flag. UI
  shows a "changes on 1 Jan 2027" hint on affected rows until applied.
- Scheduled rule (2027-01-01): HDFC Mid Cap → ₹500 (50000), HDFC Small Cap
  → ₹500 (50000), Motilal Oswal Green ₹500 → ₹1,000 (100000) —
  Motilal row is matched/created now at its current ₹500. (The planned
  "changes on 1 Jan 2027" row hint was dropped on user request — the
  schedule applies silently at boot.)
- Add: Invesco Flexi Cap SIP ₹1,000/month (100000 paise), billingDay 1,
  category Investments, added now but due reminders suppressed until
  2027-01 (lastPaidMonth pre-set to 2026-12; dueDate 2027-01-01) so it
  "starts from Jan 1st".
- Remove: Emergency Fund SIP (₹120, last-day) — delete the row now and
  enqueue the cloud delete (fixed_expenses sync).
- ORDER in FixedExpensesScreen gains 'invesco' before 'midcap'.

### 11e. Meal-logging reminder toggle inside Meal Logger
- New persisted `mealRemindersEnabled` (default ON) in the meal store
  (AsyncStorage-persisted, syncs nothing new).
- Toggle UI: switch row in MealLoggerScreen header ("Meal reminders").
- scheduleAllReminders skips all 4 meal slots when OFF; the missed-meal
  nudge (11c) is also gated by it. Toggling calls scheduleAllReminders
  once (cancel-all + reschedule without meal slots).

### 11f. Lent & Borrow — native share sheet instead of clipboard copy
- Replace `Clipboard.setStringAsync` in copyGroupDetails (LentBorrowedScreen)
  with React Native `Share.share({ message })` — the Android share sheet
  offers WhatsApp, Instagram, Telegram, etc. Keep clipboard as a silent
  fallback only if the share sheet is unavailable. Web mirror
  (LentBorrowedPage) keeps its copy button (navigator.clipboard) since the
  web has no share sheet everywhere.

### 11g. Receive flow for the Lent & Borrowed feature (default button on expansion)
- **Every lent entry card** (LentBorrowedScreen receivables) shows a
  "Receive" button when the card is expanded.
- Tap → modal: enter amount received (₹, integers in paise).
- On confirm, walk that borrower's/group's outstanding lent entries
  ascending by date: fully-covered entries get removed; the first
  partially-covered entry is reduced by the remainder; the screen then
  shows remaining entries with adjusted amounts.
- **Log:** each receive is appended to a receive log (amount, date, per-
  entry breakdown) persisted in an AsyncStorage-backed store; NOT shown
  inline — accessible via a "Log" option inside the Receive modal. The
  receive write also goes through the existing sync queue so the adjusted
  lent entries stay consistent with the cloud.
- Scope confirmed by user: applies ONLY to the Lent & Borrowed feature
  (not general expense transactions).

### 11h. Credit card pay — allow ₹0 when due is ₹0 + auto-roll due date
- Bug: when a card's remaining due is ₹0, the Pay sheet rejects entering 0
  ("invalid") so the user can never clear/confirm a paid-off bill.
- Fix: allow 0 as a valid payment amount. When the remaining due reaches 0
  (payment applied or 0 submitted on an already-clear bill), advance the
  card's billing/due date to the same day next month so the cycle keeps
  moving without a stale overdue state.

### Verification checklist
- mobile: npm run typecheck, npm run lint, npm test (new tests green),
  npm run android manual pass: drawer nav, one reminder per slot, Receive
  flow end-to-end, share sheet, toggle.
- web: typecheck/lint/test/build (LentBorrowedPage + OffersPage untouched
  behavior).
- Migration: none required (no new tables; fixed-expense changes go
  through the existing sync queue upsert/delete).

---

## 12. Backfill — 2026-10-17 batch (v4)

Feature-log entries for the 11 commits shipped on 2026-10-17 (PLAN.md was
quiet during that batch; recorded here chronologically).

- **8afc650 fix(sync):** serialize sync-queue `enqueue` calls and await the
  in-flight flush when a garage pull finishes — two writers can no longer
  interleave on the queue file, and the last mutation is never left
  unflushed.
- **8272751 feat(garage):** new fuel-fill form defaults the price to the
  vehicle's last fill price (still editable), removing the most common
  retype.
- **b4f707b feat(sleep):** live-ticking Bedtime home-screen widget showing
  the elapsed session; a session whose bedtime passed while the device was
  off is treated as lost so the widget never shows a runaway "hours
  asleep" value.
- **f05f4e7 fix(tasks):** completing a task cancels its due-time reminder
  instead of letting it fire for a finished task.
- **1e844a9 fix(meals):** dinner slot moved 21:30 → 20:30 and morning-brief
  re-timed to de-stagger from nearby reminders; `cancelAll` hardened so a
  partial cancel failure cannot strand duplicate reminders.
- **a3e18e4 + dac889e feat/fix(notifications):** weekly podcast reminder
  (Fridays 8 PM IST) was added and then removed after reconsideration;
  both shipped and recorded for completeness.
- **926fba7 feat(wealth):** Loans screen gains quick +/− outstanding
  adjust buttons (`adjustLoanAmount`, clamped at 0) for part-payments and
  top-ups without opening the edit form.
- **a5f2cba feat(offers):** Offers module (mobile + web mirror +
  `0043_offers.sql`) — coupon codes, merchant discounts and expiry
  reminders via the shared reminder scheduler; non-spend annotations (no
  `transactions` write — documented in ARCHITECTURE.md §3.1).
- **9c9a8b0 refactor(nav):** drawer trimmed to the five most-used tools
  (later superseded by the flat-nav drawer in §11b, `e5ee575`).
- **9a21698 fix(equity):** two-strike Kite sync reconciliation — sync ops
  that cannot find their holding twice get reconciled instead of retrying
  forever, plus NaN guards so malformed rows cannot poison the dashboard;
  new `holdings.missing_sync_count` column
  (`0044_holdings_missing_sync_count.sql`).

---

## 13. Compact Stats Widget (v4)

The home-screen "Report" quick-action tile (static icon + label, tap →
combined report) becomes a 2×2 auto-scrolling stats carousel.

- **Cards (7, one visible at a time):** MONTHLY SPEND (₹, pink), CC BILLS
  (₹, amber), BANK BALANCE (₹, blue), NET LENT / NET DEBIT (₹, green when
  lent, red when net borrowed), TASKS LEFT (count, purple; green ✓ at
  zero), NET WEALTH (₹, teal), MARKET TODAY (day change ₹ + % with the
  portfolio's net value below it — green for a gain, red for a loss; the
  change % uses the same formula as the Wealth dashboard's day-change
  card: change ÷ (value − change)).
- **Auto-scroll:** the cards live in a `ViewFlipper`
  (`android:flipInterval="3000"`, `android:autoStart="true"`,
  `android:inAnimation="@anim/widget_fade_in"` /
  `android:outAnimation="@anim/widget_fade_out"`) — the launcher flips and
  fades them every 3 seconds with no timers and no battery cost, and it
  keeps running while the app is closed. `ViewFlipper` is a
  RemoteViews-supported layout, so this stays inside the widget sandbox.
  - Framework detail: AOSP `ViewFlipper` only calls `startFlipping()` from
    `onAttachedToWindow()` when `mAutoStart` is true — `flipInterval` alone
    never starts the rotation, so `android:autoStart="true"` is required.
  - The public XML attributes are `android:inAnimation` /
    `android:outAnimation` (the older `android:animation` /
    `android:animationOut` names are not public API and fail AAPT
    resource linking).
- **Tap targets:** every card has its own PendingIntent → deep link:
  `meridian://monthly-spend`, `meridian://credit-cards`,
  `meridian://bank-accounts`, `meridian://lent-borrowed`,
  `meridian://tasks`, `meridian://wealth` (all handled in App.tsx →
  FinanceTab / TasksTab / InvestmentsTab).
- **Data flow:** JS `services/statsWidget.ts` — `computeWidgetStats`
  (pure, tested) reads the finance/tasks/equity/garage stores: monthly
  spend uses **the exact rule of the in-app Monthly Spend screen**
  (transactions of type `expense`/`vehicle_service` in the current month,
  minus fixed expenses and the Rent/SIP/Investments/Housing/Wallet-Load
  categories, plus this month's garage fuel fills); cc bills = **Σ card
  balance** — the same rule as the Credit Cards screen per-card due, the
  Balance Summary card-outstanding total, the net-worth formula and the
  web Credit Cards page (`balance ?? current_outstanding`). The gross
  statement (`billAmount`) is deliberately not used because it ignores
  payments already made against the bill; bank balance = Σ accounts; net
  lent = Σ outstanding lent − Σ outstanding borrowed; tasks = open tasks
  due today or overdue; net worth = holdings + FDs − loans; market today =
  `getTodayPnL()` (holdings × (price − prev close)) with the portfolio
  value from `getPortfolioValue()`. Snapshot JSON
  → `NativeModules.StatsWidgetBridge.setStats` → SharedPreferences
  (`meridian_stats_widget`) → native redraw (same pattern as the Bedtime
  widget).
- **Refresh:** App.tsx boot (plus a 2.5s retry, because the persisted
  stores hydrate asynchronously), after every foreground sync, and when the
  app goes to the background. Missing rows degrade to `—` — never blocks
  on app state.
- **Native:** `widgets/StatsWidget.kt` (parses JSON with org.json,
  formats ₹ as `₹845`/`₹1.2k`; net lent flips label NET LENT → NET DEBIT
  and colour; tasks 0 → green "✓"; placeholders `—` when data is
  missing), `StatsWidgetBridgeModule`, `StatsWidgetPackage` registered in
  MainApplication; the old `CombinedReportWidget` class and its provider
  xml are removed (manifest receiver → `.widgets.StatsWidget`).
- **Refresh:** App.tsx boot + after every foreground sync completes.
  Missing rows degrade to `—` — never blocks on app state.
- **Tests:** `services/__tests__/statsWidget.test.ts` (9) — monthly
  outflow-only spend, malformed-row resilience, card bill fallback,
  account sums, lent/borrowed netting (incl. negative net), IST task
  filter, non-finite net worth.

---

## 14. Asset Allocation consistency + repo cleanup (v4)

- **Bug:** the Wealth tab's ASSET ALLOCATION donut built its legend from
  *every* holding, so a leftover row (sold out, zero quantity, malformed
  numbers) still produced a phantom slice — "Gold" / "Equity" categories
  the user does not actually hold. The web dashboard already filtered
  `value > 0`, so mobile and web disagreed (the inconsistency).
- **Fix:** one shared rule, now in `modules/equity/store.ts`:
  - `allocationCategoryOf(holding)` — an explicit category wins (trimmed
    and validated against `ALLOCATION_CATEGORIES`), otherwise the holding
    type decides (mf → Mutual Funds, etf → ETF, equity → Equity, other →
    Other). Unknown category strings are ignored instead of creating a
    bogus bucket.
  - `holdingValueOf(holding)` — value guarded against non-finite numbers.
  - `allocationBuckets(holdings)` — only holdings worth something are
    bucketed, so nothing empty can ever show up as a slice.
  - The dashboard donut, the list tabs (Equity / Mutual Funds) and the
    Portfolio Breakdown drill-down all read from these helpers, so the
    donut and the lists can never disagree. The web app mirrors the same
    rule (`allocCategoryOf` + `value > 0` filter) — one behaviour on both
    platforms.
- **Tests:** `modules/equity/__tests__/store.test.ts` — category
  fallbacks, explicit/trimmed/unknown categories, zero-value rows skipped,
  bucketing + percentages.
- **Repo cleanup:**
  - Removed 3 dead files with zero references: `shared/components/SoftScrollView.tsx`,
    `shared/components/SyncPulse.tsx`, `shared/hooks/useSpeechToText.ts`.
  - Removed the now-unused `CombinedReportWidget` (replaced by StatsWidget)
    and its provider xml.
  - Cleared 62 lint warnings across 28 files (unused imports, unused
    locals/args, empty catch blocks). CI lints the whole tree with
    `--max-warnings 80`; the repo now reports 12 warnings (all
    intentional `console` diagnostics) instead of 74.

---

## 15. Widget CC BILLS + snapshot date order (v4)
- **CC BILLS (widget):** the widget summed the gross statement
  (`billAmount`, ignoring `paidAmount`) and preferred a stale
  `currentOutstanding`, so the number did not match anything in the app.
  It now uses the app's single rule — **Σ card balance** (Credit Cards
  screen per-card due, Balance Summary card outstanding, net worth, web
  Credit Cards page). Three new tests cover balance priority, the
  partly-paid bill case and the `balance`-missing fallback.
- **Snapshot dates order:** Portfolio History's "SNAPSHOT DATES" list was
  built from the chart array (chronological, oldest first) while "View All"
  (SnapshotDates) listed newest first. The list now shows the newest dates
  first — same order as the full list — while the chart itself stays
  chronological and tapping a row still highlights the right chart point
  (the list rows carry the original chart index).

---

## 16. Notification hygiene: service spam + market-sync watchdog + MF SIP naming (v4)

- **Vehicle service reminder was spamming.** The trigger was a rolling
  "now + 60 min" with a constant dedup key (`service_<vehicle>`), so every
  app open re-armed it and a due service could notify every hour (and a
  delivered notification is no longer in the scheduled list, so the dedup
  scan could not stop it either). It now fires **once per day per vehicle**
  at 9:00 AM (today if still ahead, otherwise tomorrow) with a day-keyed
  dedup (`service_<vehicle>_<YYYY-MM-DD>`).
- **Market-sync watchdog** (`services/marketSyncWatchdog.ts`) — one
  notification per day when the market data has not synced since the
  previous trading day:
  - **Never on Saturday or Sunday** (market holidays).
  - **At most one notification per calendar day** — day-keyed dedup key plus
    a persisted "already notified" marker, so repeated app opens never
    stack copies.
  - Kite freshness uses `holdings.last_synced_at` (set by
    `kite-holdings-sync`); MF/ETF NAV freshness uses `holdings.updated_at`
    (set by `refresh-portfolio-prices`). A holding counts as fresh when it
    was synced on or after the **previous trading day** — mutual fund NAV
    for a day is published the next morning, so "today's NAV missing" is
    normal and never triggers the warning.
  - Runs on app boot and on every foreground; tapping the notification
    opens the Wealth dashboard (new `InvestmentsDashboard` tap target).
  - Holdings rows now carry `lastSyncedAt` / `updatedAt` in the mobile
    store (mapped in `useEquitySync`).
- **Mutual funds are SIPs due on the 1st**:
  - `holdingDisplayName()` appends " (SIP)" to mutual fund names in the
    holdings list, dashboard preview and portfolio breakdown (mirrored in
    the web app's holdings list).
  - `MF_SIP_DAY = 1` — the SIP day defaults to the 1st for every MF row
    (mobile pull mapping + web holding form), and migration
    `0045_mf_sip_day.sql` backfills existing MF rows to `sip_day = 1`.
- **Tests:** `services/__tests__/marketSyncWatchdog.test.ts` (11) — weekend
  skip, previous-trading-day maths, Kite/MF freshness rules, one
  notification per day; `modules/equity/__tests__/store.test.ts` — the
  " (SIP)" name rule.

---

## 17. Wallets section (Balance Summary) (v4)

- **New entity `wallets`** (migration `0046_wallets.sql`): `id`, `user_id`,
  `name`, `amount` (paise) + RLS ("User owns wallets") and realtime
  publication, so mobile and web mirror each other instantly.
- **Store:** finance store gains `wallets`, `seedWallets()` (idempotent),
  `setWalletAmount()` (never negative / non-finite) and `deleteWallet()`;
  edits go through the central sync queue (`wallets` entity) and the cloud
  pull merges them like every other entity.
- **Wallets live inside the Bank Balances section** — not as a separate
  section or card. The wallet rows are appended under the bank account
  rows in the same section (mobile: Balance Summary → "Bank Balances",
  which now opens expanded by default; web: the "Bank balances" card).
  Wallet balances are cash, so they count towards the section total and
  the net worth (no minimum-balance rule applies to them).
  Wallet balance is never shown as a standalone card (not on the home
  screen and not on the stats widget).
- **Standard providers** seeded on first open (stable ids so balances
  follow the row across devices): Amazon Pay, PhonePe, Zepto, Blinkit,
  BigBasket — editable in `WALLET_PROVIDERS` (mobile
  `modules/finance/store.ts`, web `hooks/data/useWallets.ts`). Rows for
  providers that leave the catalog (PayPal, Airtel Thanks) are pruned
  automatically, locally and in the cloud (`RETIRED_WALLET_IDS`).
- **Migration note:** the `wallets` table uses `gen_random_uuid()::TEXT`
  (not `uuid_generate_v4()` — the uuid-ossp extension is not enabled on
  the hosted project) and adds the table to the realtime publication in a
  best-effort block so a publication error can never block the migration.
- **Tests:** `modules/finance/__tests__/wallets.test.ts` (5) — seeding is
  idempotent, balances update in paise, negative/NaN amounts are rejected,
  deletion, and the provider list.

---

## 18. Credit card reward points (v4, not yet pushed)

Reward points per card, with the ₹ value derived from the card's reward
program.

- **Rules** (`modules/finance/cardRewards.ts`, mirrored in
  `web/src/lib/cardRewards.ts`): IDFC (FIRST) style cards are **4 points =
  ₹1**; **cashback cards are direct cashback (1 pt = ₹1)**; every other
  card defaults to 1 pt = ₹1. The rule is matched on the card name/bank.
- **Data:** new `credit_cards.points` column (migration
  `0047_credit_card_points.sql`, applied to the hosted project) + a
  `points` field on the mobile `CreditCard` type, the web `CreditCard`
  type, and the sync payload/pull mapping.
- **Mobile:** every card in the Credit Cards list shows its points and the
  reward value (`12,400 pts · ₹3,100 rewards`; cashback cards show
  `· ₹8,200 cashback`). The card detail screen has a **Reward Points**
  block (points, reward value, rate) with a pencil editor to set the
  points collected.
- **Web:** the card grid shows the points + reward value; the card detail
  page has a "Reward points" stat; the add/edit forms have a "Reward
  points" field with the live rate hint.
- **Tests:** `modules/finance/__tests__/cardRewards.test.ts` (8) — rule
  matching (IDFC / cashback / default / by bank), point valuation, invalid
  input handling, rounding.

---

## 19. Pill Reminder with Skip / Remind-in-30-min actions (v4, not yet pushed)

A medication (pill) reminder module, opened from the More menu, whose
notification panel carries two action buttons — the way MyTherapy does it.

- **Data:** new `medications` table (migration `0048_medications.sql`:
  name, dosage, `times` JSONB of daily "HH:MM" doses, notes, active) with
  RLS + realtime. Mobile store `modules/medications/store.ts`
  (AsyncStorage-persisted, every write pushed through the sync queue) and
  `useMedicationsSync` for the cloud pull/push.
- **Screen:** More menu → **Pill Reminder** (`PillReminderScreen`): list of
  medicines with dose-time pills, pause/resume, edit, delete, "Sync from
  cloud"; add/edit modal with name, dosage, times ("08:00, 20:00") and
  notes.
- **Reminders:** `services/medicationReminders.ts` schedules one local
  notification per dose for the next 2 days (re-armed on boot and whenever a
  medicine changes). Skipped doses are not scheduled again that day
  (`skipDose`, day-scoped keys).
- **Notification actions:** a notification category `medication-reminder`
  with two buttons — **⏭ Skip** (marks the dose skipped for the day) and
  **⏰ Remind in 30 min** (re-schedules the same dose 30 minutes later).
  The category is registered in `notificationService.setupChannels`, the
  buttons work both in the foreground (`setupNotificationHandler` now
  forwards the action identifier + notification id) and with the app closed
  (background task `meridian-medication-action` registered through
  `Notifications.registerTaskAsync`).
- **Tests:** `modules/medications/__tests__/medications.test.ts` (17) —
  dose-time parsing/validation, next-occurrence maths, skip bookkeeping,
  scheduling rules (active only, skipped doses skipped, category attached)
  and both action handlers.

---

## 20. Automatic sleep tracker (accelerometer + smart alarm) (v4)

Sleep tracking that works like the "Automatic Sleep Tracker" Android apps:
the phone itself is the sensor, so **no watch is needed**. It sits *alongside*
the existing manual one-tap session and the usage-stats auto-detect.

- **Native service** (`mobile/android/.../sleep/`):
  - `SleepMotionService` — a foreground service (`specialUse` type) that
    samples the accelerometer every 5 s, all night (screen off, app closed) and
    stores one bucket per minute with the peak movement. Movement = the
    distance from 1 g plus any orientation change (picking the phone up or
    turning it over).
  - `SleepMotionStore` — SharedPreferences persistence of the config, the
    timeline (36 h retention) and the alarm state, so the tracker survives
    app kills and reboots (`SleepMotionBootReceiver`).
  - `SleepMotionConfig` — settings (sensitivity, night window, wake window,
    alarm mode, snooze). The movement thresholds are mirrored in TypeScript so
    JS and native always agree.
  - `SleepMotionModule` / `SleepMotionPackage` — the RN bridge
    (start / stop / setConfig / getStatus / getBuckets / clearBuckets /
    stopAlarm), registered in `MainApplication`.
- **Inference (TypeScript, unit tested)** —
  `modules/sleep/sleepInference.ts`: `inferSleepSession()` turns the timeline
  into a sleep session — still stretches separated by a short awake gap stay in
  one block, the block is clipped to the night window, the bedtime is the
  moment the phone was put down and the wake time the moment it was picked up
  (end of the main sleep stretch), plus the night wake-ups and a confidence
  score.
- **Smart alarm** — inside the wake window the alarm rings on the first sign of
  movement (light sleep) or at an exact time, with **Stop** and
  **Snooze N min** buttons on the notification, alarm-volume audio and
  vibration.
- **UI** (Sleep Tracker screen): "Automatic tracking" card with the on/off
  switch, live status (tracking / still for Xh Ym), sensitivity, night window
  and smart-alarm settings (time pickers), plus a "Detected automatically"
  card with Save / Dismiss. Detected sessions are saved automatically
  (toggle) as `source = 'auto-motion'`.
- **Tests:** `modules/sleep/__tests__/sleepInference.test.ts` (11) — thresholds,
  midnight-wrapping windows, a normal night, night wake-ups, sensitivity
  behaviour, the wake time at the end of the main stretch, stillness streaks.
- **Permissions:** `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`.

---

## 21. Clock + Sleep home-screen widget (2x2) (v4)

A 2x2 home-screen widget that mirrors the reference design: the date
("Saturday 17"), a live clock with seconds ("09:34 53"), the last night of
sleep inside a neon-green pill and a weather line.

- **Layout:** `res/layout/widget_clock_sleep.xml` — the clock parts are
  `TextClock` views, so the widget keeps itself up to date (the seconds tick
  every second) without any periodic work. The sleep pill
  (`drawable/widget_sleep_pill.xml`) is a layer-list: a rounded body plus the
  raised "island" on the right that carries the duration ("8H 42M"). Inside it
  a dotted timeline (`widget_sleep_dots.xml`) carries the two REM windows
  (`widget_sleep_rem_bar.xml`).
- **Native:** `widgets/ClockSleepWidget.kt` (provider) +
  `ClockSleepWidgetBridgeModule.kt` / `ClockSleepWidgetPackage.kt` (JS bridge).
  The REM segments are positioned by padding a full-width progress bar, so the
  segment lands exactly on the timeline on every launcher.
- **Data:** `services/sleepWidget.ts` pushes the last night (duration, bedtime,
  wake time and the two REM windows derived from the sleep cycle) to the
  widget; the widget refreshes whenever a sleep entry is logged and on app
  foreground. The weather line is a static "19 °C" placeholder until a weather
  API is wired into the same payload.
- **Tests:** `modules/sleep/__tests__/sleepWidget.test.ts` (5) — the latest
  night is picked, the duration and both REM windows are derived correctly.

---

## 22. Day change for mutual funds (v4)

The day's gain only covered equity — mutual funds never contributed because
they had no `prev_close`.

- **Root cause:** `refresh-portfolio-prices` only priced a fund when
  `holdings.scheme_code` was set. Every fund that stores its **ISIN** in
  `symbol` (with no scheme code) fell through to the Yahoo equity feed, which
  has no quote for a fund → the holding was never refreshed and never got a
  `prev_close`. Live check: 5 of 6 holdings failed, only the equity one
  updated.
- **Fix:** the edge function now resolves a fund's AMFI scheme code from the
  scheme code, the scheme name (search) **or the ISIN** — the ISIN is looked
  up in the official AMFI NAV list (`amfiindia.com/spages/NAVAll.txt`, both the
  payout and the reinvestment ISIN columns). The NAV history then comes from
  mfapi.in, where the previous entry is the previous trading day's NAV — the
  day change of a fund is NAV to NAV. The response now also reports the price
  and prev_close per holding.
- **Result (verified live):** 6/6 holdings refresh, every holding carries a
  prev_close, so the day change covers equity **and** mutual funds.
- **UI:** the Wealth dashboard's "DAY CHANGE" now shows the split
  (`Equity ±₹… · MF ±₹…`) on mobile and web — stocks and funds price on
  different clocks, so one opaque number hid the difference.
- **Tests:** `modules/equity/__tests__/store.test.ts` — the day P&L split into
  equity / mutual funds / other, and the guards for holdings without a usable
  prev_close.

---

## 23. Sleep-only 2x2 widget + the 9:00 AM refresh (v4)

- **One sleep widget, 2x2:** the four quick-action widgets (Add Expense, Add
  Fuel, Add Task, Bedtime) are removed — the last night of sleep is what the
  home screen should carry. Every widget in the app is 2x2 now (Stats, Clock &
  Sleep, Sleep).
- **New widget** (`widgets/SleepStatsWidget.kt` +
  `res/layout/widget_sleep_stats.xml`): the compact last night — the duration,
  the bedtime → wake time, the wake-ups and the 5-star rating, with the two
  REM windows marked on the dotted timeline inside the green pill.
- **Daily refresh at 9:00 AM** (`SleepWidgetScheduler` +
  `SleepWidgetAlarmReceiver`): an inexact repeating alarm redraws the sleep
  widgets every morning (the alarm is re-armed on boot and whenever the widget
  is drawn). The data itself is pushed from JS (`services/sleepWidget.ts` →
  both widget bridges).
- **Clock & Sleep hardened:** the provider never crashes the launcher any more
  (a failed render falls back to a plain clock), and the risky
  `previewLayout` / `updatePeriodMillis` attributes are gone.
- **The real cause of "An error occurred when loading widget":** Android only
  allows the view classes annotated with `@RemoteViews.RemoteView` inside a
  widget layout — a plain `<View>` is **not** one of them, so the launcher
  refused to inflate both sleep widgets. The spacers and the timeline are
  `TextView`s now (the Stats widget never used a plain `<View>` and always
  worked).

---

## 24. Pillow-friendly sleep detection + the interruption rules (v4)

- **Sustained movement:** the native tracker now records, next to the peak
  movement of the minute, the number of **seconds of sustained movement**
  (`MotionBucket.movingSeconds`). A minute only counts as awake when the
  movement was sustained (20 s on medium sensitivity, 30 s on low, 12 s on
  high) — a bump of the mattress under a pillow is no longer a wake-up.
  **Medium sensitivity is the right setting for a phone under a pillow.**
- **The wake time** now follows the wake window: a movement inside the wake
  window is the wake-up, an earlier movement is a short interruption and the
  night goes on (it then lasts until the end of the wake window).
- **Interruption rules:** a gap of up to **5 minutes** is a normal interruption
  (a quick phone check counts), a gap of **5–10 minutes** is ambiguous — in
  the morning the app asks "was that a long interruption, or did your sleep
  end there?" and, for a long interruption, asks how long the user was up and
  takes that time out of the sleep. A gap of **more than 10 minutes** ends the
  night right there.
- **Tests:** `modules/sleep/__tests__/sleepInference.test.ts` (25) — the pillow
  rules, the interruption classification, the pending-gap question and both
  answers.

---

## 25. Sleep screen v3 (v4)

- The order is now: **LAST NIGHT** (hero) → the detected night → the
  automatic tracking card → **Going to bed** → the chart / insight / settings →
  the compact history. The line "Uses the motion sensor — no watch needed" is
  gone.
- **Compact history** (the last 5 nights, one line each) with a **View all (n)**
  button that opens the new **All Sleep Logs** page (`SleepHistoryScreen`) with
  the summary (nights, average, total), every log and the edit modal.
- **"Log last night"** — the habit-style one-tap action for the previous night
  only: the length comes from the user's own 7-night average (7 hours without
  history) and the wake time is 7:00 AM.
- **Rate your sleep out of 5** — a star row under the last night (saved on the
  entry, also shown on the sleep widget).

---

## 26. Wallets in their own section (v4)

- The Balance Summary now has a **Wallets** section next to the Bank Balances
  (mobile + web) and the Bank Accounts screen shows the wallets in the same
  section as the accounts (mobile + web). The wallet rows are tappable and use
  the shared `WalletBalanceEditor` (mobile).
- Wallet balances are cash: they count towards the liquid balance **and** the
  net worth (`getTotalBalance()` = accounts + wallets), and the hero card
  splits the chips into **Banks** and **Wallets**.

---

## 27. Drawer cleanup + auto-detect removal (v4)

- The drawer no longer repeats Habits / Finance / Garage / Tasks / Wealth —
  they are in the bottom tab bar.
- The usage-access auto-detect ("Enable morning auto-detect") is removed
  together with its native module (`SleepDetectModule`), the
  `PACKAGE_USAGE_STATS` permission and the JS bridge — the accelerometer
  tracker does the job now.

---

## 28. Card bill payments + cloud sync hardening (v4)

- **The web "Pay bill" left the bill standing.** It only wrote `paid_amount`
  and `current_outstanding`, so the card kept its old (past) `due_date` and its
  old `bill_amount` — the mobile app pulled that state and kept showing the
  bill as due. It now clears the card the same way the mobile app does: the
  due date rolls to the next billing day and the bill amount, the paid amount
  and the balance go back to zero. The bill payment transaction is written
  with the same shape as on mobile (`linked_card_id`, "Credit Card Bill").
- **A billing day of 31 skipped a month** — `new Date(year, month, 31)` rolls
  over to the 3rd of March. The roll is now clamped to the last day of the
  month (31 Jan → 28 Feb) in both apps (`nextCardDueDate`).
- **An UPDATE that matches no row is now an error.** PostgREST reports no
  error when an update hits 0 rows, so a payment for a card the cloud did not
  know yet was silently dropped and the next pull restored the old state. The
  sync queue now falls back to an upsert when the update hit 0 rows (the card
  writes carry the full row, so the upsert has every NOT NULL column).
- **The persist-key bump no longer wipes local data.** The finance store moved
  to `meridian-finance-storage-v15` for the `wallets` rows, but the storage
  falls back to the previous key and the migration carries the state forward —
  an app update must never throw away a local edit that has not been pushed
  yet.
- **Tests:** `services/__tests__/syncQueueCloud.test.ts` (3) — the upsert
  fallback, the normal update path and a failing write staying queued;
  `modules/finance/__tests__/cardBill.test.ts` (6) and
  `web/src/lib/__tests__/cardBill.test.ts` (5) — the due-date roll.

---

## 28. HP Pay + the fuel payment mode (v4)

- **HP Pay** is a standard wallet next to Amazon Pay / PhonePe / Zepto /
  Blinkit / BigBasket (mobile + web).
- The **fuel form asks how the fill was paid** (Cash / UPI / Card / HP Pay).
  A fill paid from HP Pay **moves the wallet balance** — and an edit or a
  delete moves it back.
- **The fuel edit inconsistency is fixed:** a fuel fill and its
  `fuel_purchase` transaction are two views of the same purchase, so they are
  linked by the new `transactions.linked_fuel_fill_id` column (the old
  date+amount match broke as soon as one of them was edited). The sync now
  runs **both ways**: editing the transaction moves the fill (and the price per
  liter is recomputed from the liters), deleting one deletes the other — the
  mileage and the spend can never disagree.
- Migration `0050_fuel_payment_mode.sql` (`fuel_fills.payment_mode` +
  `transactions.linked_fuel_fill_id`).

---

## 29. Quiet sleep tracking + compact widgets (v4)

- **The "Tracking your sleep" notification is no longer a shade notification.**
  Android requires a foreground service to show one, so it stays — but the
  channel is at the lowest importance (silent, no badge), the notification is
  not ongoing (it can be swiped away and does not come back until the service
  restarts) and it has no timestamp. The user-facing feedback is now a
  **brief heads-up banner in the notch area** ("Sleep tracking on") that
  removes itself after 10 s — the same treatment as the detected-night banner.
- **The green sleep bar fits the 2x2 cell now.** The pill was 46dp tall with a
  78dp "island" — wider than the widget. It is now 26dp tall with a 54dp
  island, the clock is 25sp, the paddings are 8dp and the REM time labels
  (which did not fit) are gone — the REM windows stay on the timeline. The
  sleep-only widget got the same treatment.
- **The night window is 21:30 → 09:30** (it was 21:00 → 12:00) in both the TS
  and the native config. Installs that still carry the old default are
  migrated by the sleep store (`meridian-sleep-storage` v2) — a window the user
  never changed themselves.

---

## 29. OxygenOS widget restyle (v4)

The two sleep widgets now use the OnePlus palette: a black canvas, white type
and the OnePlus red `#EB0028` as the single accent (the sleep pill, the rating
stars, the weather icon). **The animated Stats carousel is untouched** — its
rainbow values and its own shell stay as they are.

- `values/widget_colors.xml` — the palette
- `widget_clock_sleep_bg` (the black shell), `widget_sleep_pill` (red),
  `widget_cloud` (red) + the new `widget_sun` / `widget_rain`
- `widget_clock_sleep.xml` — the **weather moved to the top row**, next to the
  date; `widget_sleep_stats.xml` — the rating stars turn red

---

## 30. Weather — GPS + Open-Meteo (v4)

The live weather for your location. Open-Meteo is free, needs **no API key and
no account**, and the coordinates are rounded to ~1 km before they leave the
phone.

- **Location:** `expo-location` (the permission plugin in `app.json` →
  `ACCESS_COARSE/FINE_LOCATION`), `Balanced` accuracy.
- **Service** (`services/weather.ts`): GPS → `api.open-meteo.com/v1/forecast`
  → the current temperature, feels-like, humidity, the WMO condition, the daily
  low/high and the rain chance. Cached for an hour; the fallback chain is
  *fresh GPS → the cached reading (up to a day) → a manually picked city
  (Open-Meteo geocoding) → nothing*.
- **Surfaces:** the **top-right of the Clock & Sleep widget** (the icon + the
  temperature, with the condition under the clock) and a **home-screen card**.
- **Tests:** `services/__tests__/weather.test.ts` (3) — the WMO code mapping.

---

## 31. Keep in touch (people) — weekly / monthly / 45 days / custom (v4)

A list of the people you want to stay in touch with, each with their own
cadence, and ONE daily digest notification (not one notification per person).

- **Cadences** (`modules/people/peopleCadence.ts`, pure + unit tested):
  `weekly` (+7 days) · `monthly` (+1 **calendar** month, clamped to the month
  end — 31 Jan → 28/29 Feb, never 3 March) · `days_45` (+45 days) · `custom`
  (+N days). The next due date is the last contact + the interval; **a person
  who was never contacted becomes due after one full interval** (the list never
  starts with a wall of overdue names).
- **Data:** migration `0049_people.sql` → `people(id, user_id, name, phone,
  email, notes, cadence, interval_days, last_contacted_at, next_due_at,
  sort_order, …)` + RLS + realtime.
- **Module:** `modules/people/` — the cadence maths, the Zustand store
  (`meridian-people-storage-v1`, every write through the sync queue), the cloud
  pull (`usePeopleSync`, the pending-edit protection) and `PeopleScreen`
  (Due now / Coming up / Later, "Mark contacted", add + edit).
- **Reminder:** ONE notification at **10:00 AM IST** listing everyone who is due
  that day (`schedulePeopleDigest()` in the notification service, the
  `people_digest` channel, a day-scoped dedup key). It is re-armed whenever the
  list changes and by `scheduleAllReminders()` on every app open. Tapping it
  opens the list through the `meridian://people` deep link.
- **Entry points:** the More menu and the drawer (no web page, no home card).
- **Tests:** `peopleCadence.test.ts` (13) + `peopleStore.test.ts` (6).

---

## 32. Night-only sleep tracking + the widget/layout fixes (v4)

The device feedback from batch 3, fixed.

### The sleep tracker is NIGHT ONLY

The tracker used to run (and show its "Sleep tracking" notification) all day.
Now it only runs **inside the night window** — 21:30 → 09:30 by default, and
the window itself is editable on the sleep screen.

- **`SleepMotionScheduler.kt`** (new) — the window maths
  (`isInNightWindow`, `nextWindowStart`) and the **exact alarm** that opens the
  window. The alarm survives Doze (`setExactAndAllowWhileIdle`) and falls back
  to an inexact alarm if Android revokes the exact-alarm permission.
- **`SleepMotionService`** — the gate: outside the window the service stops
  itself, removes the notification and arms the next night. Inside the window
  it samples the accelerometer; when the window closes it stops and re-arms.
- **`SleepMotionModule.start()`** — during the day the service is **never
  started** (so there is no notification at all); the alarm is armed instead.
  `stop()` cancels the alarm.
- **`SleepMotionBootReceiver`** — after a reboot during the day it arms the
  alarm instead of starting the tracker.
- **`SleepMotionAlarmReceiver`** — the new `ACTION_START` starts the tracker
  when the window opens (and re-arms it if the window moved).
- **`App.tsx`** — the app re-arms the tracker on every open (during the day it
  just schedules tonight, inside the window it (re)starts it).
- The **notch banner** ("😴 Sleep tracking on") is the user-facing feedback and
  it now only appears when the tracking actually starts — at 21:30. The
  foreground-service notification is silent (`IMPORTANCE_MIN`) and hidden on
  the lock screen (`VISIBILITY_SECRET`).
- The sleep screen shows **"Starts 9:30 PM"** during the day.

### The location is instant

`expo-location` was taking **3+ minutes** (a fresh GPS fix indoors). The new
order in `services/weather.ts`:

1. the **last known position** (instant, no GPS lock),
2. a fresh fix, but **never longer than 10 s**,
3. the position **cached 30 minutes ago**,

plus an 8 s timeout on the network call. The permission is only requested when
it has not been granted yet. The widget is painted with the cached weather
**immediately** and refreshed in the background (`services/sleepWidget.ts`), so
a slow GPS can never hold the widget (or the app) up.

### The widgets

- The **red sleep bar fills the widget** — the pill is `layout_weight="1"`, so
  it grows into the free space; there is no empty gap below it. The island is
  bigger (68×23dp) and the duration is 12sp.
- **Nothing overlaps** — the two REM bars and the dotted timeline are stacked
  (REM 1 → REM 2 → dots) instead of sharing one anchor point.
- The **date carries the month** ("Thu 12 Nov") and the clock uses the OnePlus
  (system) font at medium weight with tight letter spacing.
- **All the widgets are a fixed 2×2** (`targetCellWidth/Height="2"`,
  `resizeMode="none"`) — they can no longer be resized into another shape.
- The **Stats widget follows the OxygenOS palette** too (the black shell, white
  values, muted labels, the OnePlus red for the negative numbers) — **the
  carousel animation is untouched**.

### Tests

`mobile/src/modules/sleep/__tests__/sleepMotion.test.ts` (8) — the night
window maths. Total: 242 unit tests (27 suites) + 9 e2e.

---

## 33. The weather refresh, the sleep de-dup and the widget polish (v4)

The second round of device feedback.

### The weather refreshes

The weather was frozen: `pushSleepWidget()` only ran when a sleep entry
changed and the cached reading was reused for an hour.

- `services/weather.ts` — the reading is now reused for **3 hours**
  (`FRESH_MS`).
- `App.tsx` — a new `refreshWeather()` runs **every time the app is opened**
  and **every time it comes back to the foreground**: it fetches the reading
  (only when it is stale) and repaints the widget.
- The home-screen weather card refreshes on **focus**, not only on mount.
- The GPS itself was already made instant in §32 (last known position first,
  a 10 s timeout, the position cached for 30 minutes).

### One night = one sleep record

The same night ended up in the log two or three times (the motion tracker
detects it, the user logs it by hand, the quick log adds it).

- **`modules/sleep/sleepNights.ts`** — `isSameNight(a, b)`: the two sessions
  are the same night when their ranges **overlap** or when they start less
  than **60 minutes** apart. A nap in the afternoon and the night that follows
  stay separate, and a night that was genuinely split by a long wake-up also
  stays two records.
- **`sleep/store.ts`** — `addEntry` uses it (the second record for a night is
  **skipped**), and the store drops the duplicates that are already on the
  device when it hydrates.
- **`personal/hooks/usePersonalSync.ts`** — the cloud pull skips a row that
  belongs to a night we already have (it used to compare the row id only).
- **`web/src/lib/sleepNights.ts`** — the same helper for the web; saving a
  night that is already logged updates it instead of adding a copy.
- **Migration `0051_sleep_dedup.sql`** — deletes the rows in the cloud that
  overlap by at least 30 minutes or that start less than 60 minutes apart.

### The delete confirmation

The dashboard's edit modal deleted a night straight away. It now asks
("Delete this sleep record?"). The history screen and the web already asked.

### The widgets

- **Clock + Sleep** — the typography is justified: the date and the time are
  flush **left**, the weather and the battery flush **right**, and the seconds
  sit on the **time's baseline**. One font family (`sans-serif-medium`) for
  every number, the small labels in the muted grey.
- **The battery** — the Android 12+ pill shape (`widget_battery.xml`): a grey
  outline with the terminal nub and the **OnePlus red fill showing the real
  level**. It is a `ProgressBar` drawable (the same trick the REM timeline
  uses) and the percentage sits next to it. The level is read with
  `BatteryManager.getIntProperty(BATTERY_PROPERTY_CAPACITY)` — no permission.
- **The wake-ups** — a small **rotated (−90°)** label (`2 WAKES`) stands in
  the top left of the red bar, directly above the REM timeline. It is hidden
  when there were no wake-ups. The rotation is set in the layout *and* from
  the code, so it works on every launcher.
- The red bar still **fills all the free space** (the clock shrank to 22 sp
  and the weather condition moved out of the widget to make room).
- **Stats** — the seven card labels are now the OnePlus **red `#EB0028`**, the
  values stay **white**, and the carousel animation is untouched.

### Tests

`mobile/src/modules/sleep/__tests__/sleepNights.test.ts` (9). Total: 252 unit
tests (28 suites) + 9 e2e.

### The stats carousel + AM/PM caps (2026-11-13)

- **Stats widget** — the 5-screen carousel (CARD BILLS, BANK BALANCE, LENT,
  MY WEALTH, TASKS) with compact-money rows, colour-coded split-bar
  percentages and today's change in green; the page dots mark the active
  screen.
- **AM/PM in caps** in the clock and the sleep widget's alarm / bed / wake
  labels.
- **No overlap** — 11 sp rows at 8 dp padding, the stats columns rebalanced
  (alarm 1.4, battery and temperature 0.8).
- **Track width fixed** — `TRACK_INSET_DP` 30 → 44 in ClockSleepWidget and
  the split bar now measures its real pixel width.
- Total: 285 unit tests (31 suites) + 9 e2e. Pushed as `42ba114` (CI run
  #101 in progress).

---

## 34. The Meridian v2 UI reskin (s1–s32) + launch loading screen (v4, 2026-11-14)

The whole app restyled to the flat Meridian v2 reference — visuals only, no
data, state or navigation changes. Colour by meaning (red attention, amber
near-limit, mint good/gain, sky bank money, violet sleep & investments).

- **Theme tokens** — `mc` / `mr` / `mtx` / `mm` semantic tokens
  (`shared/theme/meridian.ts`); tracend and oneplus repointed onto them.
- **Component kit** — `shared/components/meridian/` (Card, Label, Chip,
  ListRow, TopBar, BarChart, Ring, ProgressBar, SemicircleGauge, StackedShareBar,
  TimelineItem, Screen with a `floating` overlay slot and forwardRef for
  scroll-to, Fab, PressScale, Rise, EmptyState…). `react-native-svg` +
  core `Animated` only — no new dependencies; every animation respects
  reduce motion.
- **16 first-pass screens** (Home, Finance, Garage, Tasks, Wealth, Drawer,
  Service history, Fuel fills, Wallet loads, Fixed expenses, Lent and borrow,
  Bank accounts, Cards, Monthly spend, Sleep, Habit tracker) + bottom-nav
  pill and side drawer (DAILY/GROW/SHOP).
- **16 second-pass screens** (#5f643c5) — All transactions (s18: search,
  category chips, month summary + budget pill, day groups), task details
  (s19) and edit task (s20), add lent/borrow and edit-balance sheets (s21,
  s23), card detail (s22), expense distribution (s24: donut + tap-to-filter
  rows), balance summary (s25: allocation bar + banks/lent/cards trio),
  notifications (s26: TODAY/EARLIER sections), log fuel fill (s27) and log
  service (s28), portfolio breakdown (s29: holdings with pick-to-scroll
  donut), loans & FDs (s30), utilities menu (s31: semantic 4-col grid +
  v2 sync card), buy list (s32: completion ring hero, collapsible
  COMPLETED). Vehicle Spend uses the service-history layout (s7).
- **Fixes while restyling**: week bars and category donut render final
  state before animating; wallet loads excluded from every spend total
  (week chart, month bars, category bars, all transaction totals);
  UTF-8/mojibake cleanup (`Â·`, `â€”`); RECENT TRANSACTIONS grouped by day
  with day totals; Floating "+" buttons for new task and new expense
  (pinned above the tab bar, via the Screen `floating` layer); inline
  bar-chart bars grow from the baseline; budget gauge value centered in
  the arc; CC utilization bar only shows when card limits are set.
- **Launch loading screen** (`shared/components/LoadingScreen.tsx`) —
  `#0A0A0C` canvas; red half-circle sun rising behind a white horizon
  with a white meridian line and two grey reflection lines; the line
  draws top→bottom (0.7s), horizon expands from center (0.6s), sun rises
  (0.9s), "MERIDIAN" fades up with letter-spacing 16→7 (0.9s), reflections
  fade in, then a looping 3dp red indeterminate bar + "Getting things
  ready" until the app is ready. Minimum display 1.8s; reduce motion
  jumps to the final frame. Android native splash background matched to
  `#0A0A0C`.
- Verification: tsc clean, ESLint 0 errors, 281 unit tests green.
