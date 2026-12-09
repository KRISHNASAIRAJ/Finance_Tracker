# IPO strategy rulebook

> Personal rule for mainboard IPOs. Implemented in
> `mobile/src/modules/ipos/rulebook.ts` and shown from the small icon on the
> IPO tracker screen.

## When

- **Wait for the last day** of the issue. Never apply before it.
- Start judging **after 2 PM** on the last day.
- Use only the numbers from **after 3 PM** on the last day - they are final by then.

## The rule

Apply **only if both** are true:

| Stat | Threshold |
|---|---|
| GMP | **above ₹10** |
| QIB subscription | **above 30×** |

- If either one is below the threshold -> **do not apply**.
- **One lot** per application, always.

## Scope

- **Mainboard IPOs only.** SME issues are never judged or applied.

## Reminder

- A notification is armed for **2:55 PM IST on the closing day** (mainboard,
  undecided issues) so the numbers can be checked right after 3 PM.
