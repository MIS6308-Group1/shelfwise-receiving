# Shelfwise Intelligence: Receive and Inspect Shipment

Sample implementation for the Shelfwise Intelligence project report, Section 16. Shelfwise Intelligence is an agentic AI
inventory management system proposed for Hartwell & Season (H&S). This app implements **Use Case 5: Receive and Inspect
Shipment** for one store (STR-0147), the major use case of the in-house system, so that the report's design can be
followed from diagram to working code:

| Report section | Where it lives in this app |
| --- | --- |
| Section 11, sequence diagram (Figure 11) | Every method logs its message number; the **Sequence** tab shows messages 1 to 22 as they happen |
| Section 12.2 and 12.3, Receiving and Discrepancy screens | `public/` (the two screens, in the report's style) |
| Section 13, database design | `src/schema.js` and `schema.sql`: the same tables, column names, data types, keys and constraints |
| Section 14, complete class diagram | `src/methods.js`: one function per method, grouped by class |
| Section 15, Method 1 `Discrepancy.resolveDiscrepancy()` | `resolveDiscrepancy` in `src/methods.js`, step by step |
| Section 15, Method 2 `ReceivingRecord.compareReceivingQuantities()` | `compareReceivingQuantities` in `src/methods.js`, step by step |
| Section 10, Use Cases 5.1 and 5.4 | `matchShipment` and `postReceipt`, with the posting rules of Use Case 1.1 in `monitorInventory` |

The sample data is the report's worked example: PO-2026-044817 for 21 units of DNM-1042-IND-32-SLM from SUP-DEN-01,
delivered on 9 December 2026 against ASN-LSD-77812, with one damaged unit. Two more shipments are added for the demo:
a sample-inspection supplier (ASN-DVD-30418) and a transfer from another store (IT-2026-001857).

## Run it

You need Node.js 22.13 or later (any current LTS version, such as 24, works). There are no packages to install: the app uses Node's built-in SQLite (`node:sqlite`).

```bash
npm start        # then open http://localhost:3000   (PORT=4000 npm start for another port)
npm test         # 21 tests: the report example, Methods 1 and 2, the Figure 11 message order and the Section 13 constraints
npm run schema   # rewrites schema.sql from src/schema.js
npm run build-demo   # writes dist/, the browser-only version used for the live demo
```

The database is written to `data/shelfwise.db`. **Reset sample data** on the page starts again from the sample.

`npm run build-demo` writes `dist/`, which runs the same app with no server: the same methods and tables, kept in the
browser instead of SQLite. Host `dist/` on any static web host (for example GitHub Pages). This is how the live demo works.

## Try it

1. **Report example.** Receive ASN-LSD-77812, count 21 with 1 damaged and submit. The system accepts 20 and opens a
   damaged discrepancy worth $18.40 with a drafted claim. Choose **Request credit**: the claim is sent, 20 units are
   posted (on hand 1 → 21, in transit 21 → 0), PO-2026-044817 becomes received and storage release SR-2026-015530 is created.
2. **Two problems on one line.** Count 18 with 1 damaged: 17 are accepted, and the damaged unit and the 3 missing units
   become two discrepancies. Return is not offered for the missing units (Method 1, step 3).
3. **Sample inspection.** ASN-DVD-30418 comes from a supplier inspected by sample. Enter damage without ticking
   **Full check** and the counts are refused (Method 2, step 2). Count 20 of 18 to see an over discrepancy.
4. **Transfer.** IT-2026-001857 has no supplier: no claim is drafted and only **Accept** is allowed.
5. **Errors.** Add UNKNOWN-ITEM or enter more damaged than counted: the app refuses and changes nothing. Scan
   PO-1999-000001: as in Use Case 5.1, a receiving record without a purchase order is created and the Store Manager is alerted.
6. **Changing your mind before approving.** Pick another action on the Discrepancy screen and the drafted claim is
   rewritten for it, unless you have edited the claim yourself.

## What is simulated

- **ERP, WMS, POS and the Supplier.** Advance shipment notices come from a sample feed (`src/seed.js`), and sending a
  claim time-stamps it instead of emailing the supplier.
- **The AI agent steps.** The Receiving Agent's summary, its explanation of the recommended action and the drafted
  claim use fixed templates in place of the LLM-Discrepancy-Prompt. In the report these are the agent's steps; the
  rules (Methods 1 and 2) are the in-house system, which is what this app implements in full.
- **The clock.** It starts at 08:40 on 9 December 2026 and moves forward with each step, so the times match the report.
- **One store and no login.** The user is the Store Manager of STR-0147 (SM-0147).

Column names keep the data dictionary's hyphens ("receiving-id"), quoted in SQL, so they match Section 13 exactly.

## Files

```
server.js            web server and JSON API (node:http + node:sqlite)
public/              the screens: index.html, app.js, style.css
src/schema.js        tables, data types and constraints (generated from the report's database model)
src/db.js            CREATE TABLE statements, row checks, SQLite store and in-browser store
src/methods.js       the classes' methods (Use Case 5) with Figure 11 message numbers
src/api.js           the operations the screens call
src/seed.js          sample data from the report
tests/               node:test suite
schema.sql           the SQL schema as text
scripts/             schema.sql writer and the static demo build
```

Built for MIS 6308 Systems Analysis and Project Management (Fall 2026) by Kevin Vo, Jiayan Ou, Cecilia Romero and
Ahmed Athar Hanif, by vibe coding with Claude (Anthropic).
