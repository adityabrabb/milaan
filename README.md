# Milaan · मिलान — the AI GST firm

Milaan does the monthly GST job a small Indian business pays an accountant
for: it matches every purchase bill against the government's GSTR-2B,
fixes the books, chases the suppliers who have not filed, and drafts the
GSTR-3B return. The owner only approves.

*Milaan* is Hindi for "matching": in GST, matching your bills to what
your suppliers filed is the whole job.

Homingo Hack Days Ed. 01 · Agents track · problem statement
**A2 — The full-stack AI firm**.

## The problem

A business may only claim input tax credit (the GST it paid on purchases)
when the supplier has reported the same bill in GSTR-1 and it shows in
the buyer's GSTR-2B. Every month the owner or their accountant has to:

1. line up hundreds of purchase bills against the 2B statement, where
   invoice numbers are typed differently (`INV/26-27/4527` vs `INV/26-27/04527`),
   GSTINs have typos, and tax is booked under the wrong head;
2. find the suppliers who have not filed, and chase them before the
   return is due;
3. claim only what 2B backs. Claiming from the books instead is an
   over-claim, which the department flags with a **DRC-01C** notice;
4. set the credit off in the legal order and work out the cash to pay.

This is slow, repetitive and expensive to get wrong in either direction:
too little claimed is lost money, too much is a notice with interest.

## Chosen statement: A2, the full-stack AI firm

A2 asks for agents that do the whole job a service firm is paid for, not
one step of it. Milaan covers the full monthly cycle:

| A2 asks for | Milaan does |
|---|---|
| The whole job, not a step | Collect → match → verify → chase → prepare → approve → file, every month, in one loop (`src/firm/pipeline.ts`) |
| Work a firm is paid for (bookkeeping, tax filing, compliance) | GSTR-2B reconciliation, book corrections, supplier follow-ups, GSTR-1 from the sales register, the GSTR-3B draft with legal set-off (reverse charge, rule 37, the section 16(4) time limit), and PMT-06 for quarterly filers |
| Agents that act, not chat | Proposes concrete actions: register edits, follow-up messages in English and Hindi, the filing |
| A human where it matters | Every outward or risky action waits in an approval queue; approval is human-only, by code; an approved book change can be undone exactly |
| A firm with clients | A business registers with its name and GSTIN (checked by its check digit) and gets an access code; each client's books are kept in their own file, and an accountant sees every client they serve on their own device |
| Runs on its own | The server runs every client's month each morning by itself (`src/server/daily.ts`), finds newly filed bills, moves follow-ups up the ladder and leaves the owner a short morning note in English and Hindi; a free GitHub Actions schedule wakes hosts that sleep |
| Hears back | When a supplier replies ("will file by the 10th", "already filed", "not our bill"), Gemini reads it in English, Hindi or Hinglish, and the reminders wait, re-check or stop to match |
| Works with other agents | An MCP server gives any agent read access and a re-check, but no approve tool |

## How it works

```
 purchase register (CSV / bill photo) ─┐
 GSTR-2B this month + next month ──────┼─► reconcile ─► verify suppliers ─► plan follow-ups
 sales register ─► GSTR-1 ─────────────┤        │                │                 │
 unpaid bills (rule 37) ───────────────┘        ▼                ▼                 ▼
                                          GSTR-3B draft ◄── summary        approval queue ─► execute
                                     (set-off, checks; PMT-06        (owner decides,     (books edited,
                                      for quarterly filers)          can undo books)      messages, filing)
```

| Step | What happens | Real or simulated |
|---|---|---|
| Collect | CSV import in Tally, Busy or Zoho layouts (columns found by name); GSTR-2B JSON in both portal layouts; bill photos and PDFs read by Gemini | Real |
| Arrive | `POST /api/inbox` takes bills and exports with the client's access code; a Gmail script (`connectors/gmail-bills.gs`) sends new bill attachments every hour. A bill is booked once, and only if it is made out to the client's GSTIN | Endpoint real and tested; the Gmail script has not been run on a live mailbox |
| Match | Five passes: exact → fuzzy invoice number → GSTIN typo → exact with amount differences → next month's 2B. Then duplicates, tax-head mismatches, blocked credit and bills in 2B but not in the books | Real, rule-based |
| Verify | GSTIN checksum and entity type from the PAN; supplier contacts from Crustdata, then the live web via Olostep | Real (needs keys); falls back to the checksum |
| Chase | One follow-up per supplier, in English and Hindi, on a three-step ladder: ask, remind, hold the GST part of the payment | Your own client: emailed through Resend (needs a key), or opened in your WhatsApp or mail for you to send, and counted once you say it went. Demo and sample shops: simulated. Email has not been sent to a live address yet |
| Prepare | GSTR-1 (B2B, B2CL, B2CS) from the sales register, as the portal's JSON; GSTR-3B Tables 3.1(a), 3.1(d), 4 and 6.1 from the same sales; reverse charge paid in cash and claimed in 4A(3); credit unpaid after 180 days reversed in 4(B)(2) and claimed back once paid (rule 37); credit past 30 November of the next year left out (s.16(4)); credit set off in the order of CGST Act s.49 and rule 88A; quarterly filers get PMT-06 in months one and two, then one return that adds up all three months (and will not file if one is missing), due the 22nd or 24th by state; the claim is checked against 2B bill by bill and head by head, and any excess blocks filing; due-date extensions found by Olostep | Real |
| Approve | Queue with idempotency keys; a newer proposal for the same target supersedes the old one; an applied book change can be undone, and only a person can undo | Real |
| Report | A morning note to the owner after the daily run: decisions waiting, credit at risk, days left | Note real; WhatsApp delivery simulated |
| File | Your own client: download the approved return in the GST offline tool's layout, file it on the portal, enter the ARN (or the CIN for PMT-06); the month counts as filed only then. Demo and sample shops: a `SIM-` reference | You file. Milaan filing by itself needs a GST Suvidha Provider licence. The file has not been tried on the live portal |

**Where AI is used, and where it is not.** The model reads bill photos,
reads what suppliers write back, and searches the web. Everything it
returns is checked before it counts: the GSTIN checksum and taxable
value plus tax adding up to the total for a bill; for a reply, one of
four intents, a real date within 60 days, and only invoices that were
asked about. A reply can only delay or stop a reminder; it never sends,
books or files anything. Without a key, or when Gemini fails, rules
read the reply instead. Matching, tax maths and the messages sent to real people are
deterministic code. No model decides how much credit to claim.

## Evidence

`npm run eval` builds synthetic months with known answers (seeded, so it
repeats exactly), plants every kind of problem at realistic rates, runs
the matcher and scores each bill.

20 months per mode, 428 bills each (400 in the register plus planted
duplicates and unbooked 2B bills), 8,560 bills per mode:

| Mode | Accuracy | Credit flagged at risk (truly at risk) | Time per month |
|---|---:|---|---:|
| Clean (light typing noise) | **100.0%** | ₹1,32,43,121 (₹1,32,43,121; over by 0.0%) | 10.5 ms |
| Hard (half the invoice numbers retyped, 30% GSTIN typos, date and rounding noise) | **99.6%** | ₹1,35,20,184 (₹1,32,43,121; over by 2.1%) | 11.0 ms |

In hard mode every miss is on the safe side: a retyped invoice that
cannot be matched is flagged "supplier has not filed" (and chased),
never claimed. Precision is 100% for every kind except
`MISSING_IN_2B` (95.5%) and `NEXT_PERIOD` (99.4%). Full per-kind tables
are in [`eval/report.md`](eval/report.md) and on the app's Evidence page.

**Bill reading (Gemini).** `npm run eval:bills` has Gemini read the 24
made-up bills in [`eval/bills`](eval/bills) (a Tally print, a designed
invoice, a till receipt and a filled-in bill book; clean, photographed,
poor and scanned PDF) and scores each field, then each bill by what it
would do to the books: booked right, refused for the owner to look at, or
**booked wrong**. Four are planted to be refused: a bad GSTIN, a total
that does not add up, another buyer, no buyer GSTIN.

Measured on 21 December 2026 with `gemini-3.5-flash-lite`:

| Outcome | Bills |
|---|---:|
| **Booked wrong** | **0** |
| Booked right | 19 of 20 |
| Refused, for the owner to look at | 1 of 20 |
| Bad bills caught | 4 of 4 |

The refused one is a poor photo of a till receipt whose GSTIN it misread;
the checks stopped it. That is one run on 24 drawn bills, so it shows the
checks work, not how often a real photo will be read right. Every reading
is in [`eval/bills-readings.json`](eval/bills-readings.json) and the full
score in [`eval/bills-report.md`](eval/bills-report.md).

**The deck.** `tests/deck.test.ts` works out every demo and evaluation
figure in the deck and the video again and fails if one is off.

## Reliability

- **Idempotent runs.** A run's id is a hash of the period, the inputs,
  the follow-up state and the date. The same inputs give the same run,
  and opening a page does not redo work.
- **Idempotent actions.** Each proposal has a key, and a key executes
  once, ever. A book edit checks the value it expects to replace, so a
  stale proposal cannot overwrite a newer edit.
- **Retries and fallbacks.** Outside calls retry with exponential
  backoff, then fall back (no contact found → manual follow-up; no
  extension found → the normal due date). A failed source never fails
  the run.
- **Paced follow-ups.** A supplier gets at least 3 days between one
  message and the next rung of the ladder, so a reminder never follows
  the first ask the same day. A reply paces it further: no reminder
  before a promised date, a 3-day re-check after "already filed", none
  at all during a dispute until the owner decides.
- **Clients kept apart.** Each client has its own file and its own
  write queue; client ids are made by the server and checked before
  any file is opened. Access codes are 60-bit random, stored only as a
  hash. A registered client cannot load a GSTR-2B made out to another
  GSTIN. Every visitor who opens the demo gets a shop of their own,
  known only by a random token in their cookie, and deleted when they
  sign out or after a day unopened.
- **Bounded cost.** At most 5 supplier lookups per run, largest credit
  first; profiles are reused for 30 days; the due-date check runs once a
  day.
- **Observability.** Every run logs each step with attempts, timing and
  result (Run log page), and every decision goes to an audit trail.
- **Nothing sent twice.** An approved email is saved before it is sent
  and carries its own key, so a retry after a lost answer is harmless;
  one that cannot be sent goes to the owner with the reason.
- **Human-only approval.** `decide()` throws for an agent actor, so even
  an added MCP tool could not approve.

## Product

| Screen | For |
|---|---|
| Welcome | Register a business (name and GSTIN, then your own files or sample bills), sign in with an access code, reopen the clients this device knows, or open the demo shop with no sign-up |
| Your month | The month as four steps (bring your files, fix your books, chase suppliers, file GSTR-3B), each with its state and one button; the step waiting on you stands out. Under it: today's morning note, credit claimable now, at risk, moving to next month, cash to pay, and every bill as one cell |
| To approve | One tab per step. The next decision is open with the exact message or register edit; a decision moves on to the next one, and a finished step points to the next. Supplier messages can be approved together; an applied book change has an undo |
| Bills | Every bill with its status and reason, filterable by group |
| Suppliers | Supplier replies (paste what they wrote, or tap a sample), each read and stamped with what Milaan will do; who holds up credit, how to reach them, which step of the ladder; approved messages for you to send |
| GSTR-3B | The draft return (or PMT-06 for a quarterly filer), the set-off, reverse charge, rule 37 reversals, the credit left out and why, and the checks before filing; the quarter month by month; once approved, the file to upload and where to enter the ARN |
| GSTR-1 | Sales by section, the registered buyers, checks on buyer GSTINs and tax heads, and the JSON to upload on the portal |
| Run log · Evidence · Your files | Each run step by step; the eval; uploads and samples |

Accessible by default: skip link, labelled forms, colour never the only
signal (every cell and pill also has text), a phone layout, and a Hindi
font for Devanagari messages.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000: register, or open the demo shop
npm run check        # lint + typecheck + 192 tests
npm run eval         # writes eval/report.md and eval/report.json
npm run eval:bills   # Gemini on 24 bill images (needs a key)
```

Copy `.env.example` to `.env.local` to turn on the outside sources. Every
key is optional. `npx tsx scripts/live-check.ts bill.png` calls each
service once (Gemini reads the bill, Crustdata and Olostep look up a
company, Olostep checks for a due-date extension) and prints what came
back. The demo client's suppliers are made up, so outside lookups skip
them; they run for suppliers from your own files.

**MCP server.** Add this to any MCP client (Claude Desktop, Claude Code,
Cursor):

```json
{
  "mcpServers": {
    "milaan": {
      "command": "npx",
      "args": ["tsx", "scripts/mcp.ts"],
      "cwd": "/path/to/milaan"
    }
  }
}
```

Tools: `month_summary`, `list_bills`, `list_actions`, `gstr3b_draft`,
`check_again`. `npx tsx scripts/mcp-smoke.ts` starts it and calls each
read tool.

**Bills by themselves.** On Your files, download the Gmail script, paste it
into script.google.com with your Milaan address and access code, and run
`start`. Or post a file from anything else:

```bash
curl -H "x-milaan-code: YOUR-CODE" -F from=Tally -F file=@register.csv \
  https://YOUR-MILAAN/api/inbox
```

**Real email.** Set `RESEND_API_KEY` and `MILAAN_FROM_EMAIL` (an address on
a domain verified in Resend). Without them, approved messages wait on the
Suppliers page for you to send.

**Daily run.** The server runs every client's month once a day after
07:00 India time on its own. `POST /api/run` with header
`x-cron-secret` runs them on demand; `.github/workflows/daily-run.yml`
calls it every morning (set the `MILAAN_URL` and `CRON_SECRET`
repository secrets) so a free host that sleeps still gets its run.

**Deploy (free).** `render.yaml` is a Render blueprint for one free web
service: in Render, New > Blueprint, pick the repository, paste any
keys, deploy. The free plan has no disk, so registered clients reset
when the service restarts.

## Assumptions

- Regular scheme (monthly or quarterly), buyer and suppliers in India.
- The demo client and its bills are synthetic. No real business, GSTIN
  or person is used; demo contacts use the reserved `.test` domain.
- In the demo and sample shops, sending and filing are simulated. A
  sample client becomes a real one once its own purchase register,
  GSTR-2B and sales are in, and the sample data is dropped.
- Each client is one JSON file. That keeps a hackathon deploy simple; a
  firm with thousands of clients would move it to a database.
- Sign-in is an access code, not a password or OTP. The code is shown
  once at registration and on the Your files page.

## Not covered yet

Said plainly, so nobody has to find it:

- **Evidence is on synthetic data.** The 99.6% is on generated months
  with known answers, which is how the matcher can be scored at all.
  Real books will have patterns the generator does not; the next step is
  running it on real, anonymised registers.
- **Simplified rules.** PMT-06 pays the month's own tax after credit
  (the self-assessment method, not the 35% fixed sum). Rule 37 claims
  credit back when a bill leaves the unpaid list, not part by part.
  GSTR-1 covers B2B, B2CL and B2CS; exports, credit notes and the HSN
  summary are not prepared yet.
- **Bill reading is scored on drawn bills only.** There are 24, and the
  handwriting is a font, so real photos will be harder.
- **The last mile.** GSTR-2B is still downloaded by hand and the return
  is still filed by the owner: both need a GST Suvidha Provider licence
  to automate. WhatsApp opens for the owner to send, since sending by
  itself needs the WhatsApp Business API; the morning note is shown in
  the app, not sent.
- **Not tried live.** The Gmail script, Resend email and the GSTR-3B file
  are tested with stand-ins here, not against the live services.

## Stack

Next.js 16 (server components, server actions), TypeScript, plain CSS,
Vitest, the MCP TypeScript SDK, Gemini (`@google/genai`), Crustdata,
Olostep and Resend over HTTPS. No client-side state libraries.

| Folder | Holds |
|---|---|
| `src/domain` | GST rules: GSTIN, invoice numbers, periods, matching, set-off, GSTR-3B, follow-ups |
| `src/firm` | The firm loop: pipeline, steps with retries, proposals, queue, executor, audit |
| `src/ingest` | CSV, GSTR-2B JSON and bill-photo parsing |
| `src/integrations` | Gemini, Crustdata, Olostep, Resend clients |
| `connectors` | The Gmail script that sends bills in |
| `src/synth`, `src/eval` | Synthetic months with known answers, and scoring |
| `src/app`, `src/components` | The app |
| `scripts` | Eval, MCP server, MCP smoke test |
