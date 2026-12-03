# 📘 FlowDesk CRM — User Guide

*For everyone who works leads, files, partners, or field visits in FlowDesk.*
*Last updated: November 16, 2026*

---

## 1. What is the CRM?

The FlowDesk CRM is the sales and conversion workspace for our loan business. It takes a lead from the moment it enters your queue to the moment the deal is sanctioned, lost, or becomes a field visit — all in one place.

It covers:

- **Lead management** — search, filter, call, take notes, and move leads through a sales funnel.
- **Databases** — shared lists of leads organized by campaign or source.
- **Channel Partners** — CAs, firms, and other partners who refer leads to us, including agreement tracking and per-partner import.
- **Conversions (Files)** — after a lead is won, track its document checklist and workflow stages until sanction or loss.
- **Scheduling** — follow-ups and meetings attached to each lead.
- **Summaries & Logs** — period performance reports and a full activity audit trail.
- **Field Visits** — geo-tagged check-ins/check-outs with selfies, live GPS tracking, geo-fences, and a route planner.

Everything is real-time: when a teammate updates a lead or file anywhere in the CRM, your screen refreshes automatically.

---

## 2. Where to find it

In the left sidebar, open **CRM**:

| Sidebar item | What it is |
|---|---|
| **Overview** | CRM snapshot: key numbers, pipeline, upcoming follow-ups |
| **Databases** | Your shared outreach databases |
| **Channel Partners** | Partner directory, referrals, agreements, partner visits |
| **Leads → Leads Overview** | Status board and prioritized lead list |
| **Leads → Dial Queue** | The day-to-day calling queue |
| **Field Visits** | Scheduling, check-in/check-out, live map, route planner |
| **Conversions → Conversion Overview** | Month-scoped performance report with Excel export |
| **Conversions → Files** | Loan files (converted leads) and their workflow |
| **Conversions → Docs Structure** | *(Admin/Manager only)* Loan products, document checklists, doc statuses |

Two more CRM tools live under the **Reports** menu:

| Reports item | What it is |
|---|---|
| **CRM Summary** | Weekly / monthly / yearly performance report, exportable to Excel |
| **CRM Logs** | Chronological activity log of CRM actions |

> **Note:** The **Schedule** screen (`/crm/schedule`) is not in the sidebar; follow-ups and meetings are managed from each lead's detail panel.

---

## 3. Who can do what

The CRM knows three roles. What you see and what you can change depends on yours.

| Capability | Member | Manager | Admin |
|---|---|---|---|
| Work leads assigned to/shared with you | ✅ | ✅ | ✅ |
| See team-wide data (Conversion Overview team report, all leads) | ❌ | ✅ | ✅ |
| See other people's leads | Only in databases you're a member of (plus database-free leads) | ✅ | ✅ |
| Create / edit / delete databases | Own databases only | ✅ | ✅ |
| Create / edit / delete partners | ❌ | ✅ | ✅ |
| Import Excel leads (Dial Queue) | ✅ | ✅ | ✅ |
| Import partners / database leads (Excel) | ❌ | ✅ | ✅ |
| Files tracker actions (checklist, stages, sanction/lost) | View only; amount can be edited | ✅ | ✅ |
| Reopen / mark sanctioned / mark lost | ❌ | ✅ | ✅ |
| Delete a file | ❌ | ❌ | ✅ |
| Edit the Docs Structure (products, statuses) | ❌ | ✅ (edit) / read-only content edits restricted | ✅ |
| Field visits: your own | ✅ | ✅ | ✅ |
| Live Map, Route Planner | ❌ | ✅ | ✅ |

Two rules of thumb:

- **If it changes the funnel or the file workflow, it's Manager/Admin.** Members can log calls, notes, amounts, and check-ins.
- **Destructive actions ask twice.** Deleting a lead, a partner, or a file always confirms first (file deletion is admin-only).

---

## 4. The big picture — how the CRM flows

```
Lead sources                    Working the lead                    After the win
─────────────                   ────────────────                    ─────────────
Excel import  ─┐
Manual add    ─┤                Dial Queue → call → notes    →      Files (lead won)
Databases     ─┼→  Lead  ────→  status changes               →      Doc checklist
Partners      ─┤                follow-ups & meetings        →      Proposal → Clarifications → Finalizing
Field visits  ─┘                status = "Closed Won"        →      Sanctioned / Lost
```

Key ideas:

- A **lead** moves through an 11-stage status funnel (see §6.6). The funnel ends at **Closed Won** or **Closed Lost**.
- Setting a lead to **Closed Won** opens the **Convert Lead** dialog. Converting creates a **File** automatically — nothing extra to do.
- The **File** tracks the deal through four checkpoints: **In Process** (document checklist) → **Proposal to Bank** → **Clarifications** → **Finalizing**. All four complete ⇒ the file is ready to be **Marked Sanctioned** (or **Marked Lost** with a reason).
- Partner leads are special: they enter as *already Closed Won* with a product, skip the call funnel, and go straight to Files. If one turns out to be dead, mark it Closed Lost — it becomes callable again as a **Lost** partner lead.

---

## 5. Overview (CRM Dashboard)

**Where:** CRM → **Overview**

The landing snapshot of everything CRM. No actions here — it's all indicators. Click any card to jump to the relevant screen.

**KPI cards** (top row):

| Card | Meaning | Click goes to |
|---|---|---|
| **Total Leads** | All leads + how many are active | Dial Queue |
| **Converted Leads** | Leads won + % of total | Files |
| **Lost Leads** | Leads lost + % of total | Dial Queue |
| **Success Rate** | Won ÷ (won + lost) | Leads Overview |
| **Files In Process** | Files currently open + how many closed | Files |
| **Call Time** | Total talk time, HH:MM:SS | Leads Overview |

**Leads Pipeline** — bar chart of all 11 statuses with a legend. *(Read-only here; the colors are set per-person on the Leads Overview page.)*

**Files** — donut of file counts: In Process / Sanctioned / Lost, with the grand total in the center.

**Upcoming Follow-ups & Meetings** — the next 5 scheduled items with name, phone, company, and a relative time (*Today*, *Tomorrow*, *Tue*, *12 Dec*, or *3d overdue* in red). Each row opens that lead in the Dial Queue.

**Databases / Channel Partners / Field Visits** — top 4 / active-now summaries with counts and one-click "View All" links. Field visits shows who is checked in *right now* and for how long.

---

## 6. Leads

### 6.1 Leads Overview

**Where:** CRM → Leads → **Leads Overview**

Answers: *"Where is everything sitting right now?"*

- **Leads Pipeline** — a single segmented bar showing the share of all leads in each status. Hover a segment for exact numbers.
- **Status Board** — 11 tiles, one per status. Each tile shows the count and its % of all leads. Tiles with 0 leads are dimmed and not clickable; click any other tile to open that status in the Dial Queue.
- **Very High Priority Leads** — the top 5 highest-priority leads with their status, phone, company, call count, and age. Click any row to open it.
- **Lifecycle colors** — click the ⚙️ gear to customize the color of each status (stored per user, per device). "Reset to defaults" restores the standard palette. The same colors appear in the Overview dashboard.

### 6.2 Dial Queue

**Where:** CRM → Leads → **Dial Queue**

This is your calling desk. Leads appear newest-first. Open a lead by clicking its card; its full workspace slides up (see §6.4).

**Tabs** (counts update live):

| Tab | Shows |
|---|---|
| **All Queue** | Everything in your scope |
| **Archived** | Not Interested + Do Not Call + Closed Lost |
| **Meeting Scheduled** | Leads with a meeting booked |
| **Closed Won** | Won leads |

**Search** — one box across name, phone, company, email, GST/PAN, industry, city, and more.

**Filters** — pick any combination: Database (including "No Database"), Status, Industry, Source, Priority, City, State, Pincode. Active filters highlight in indigo and are counted on the **Filters** button (the button only appears on small screens). **Reset Filters** clears everything.

**Leads Per Page** — 10 / 20 / 50 / 100 / 150 / 200 (default 50).

**Pagination** — Previous / Next at the bottom when there is more than one page.

**Lead cards** show: priority pill, status badge, name, phone, company, and right-aligned stats — `Calls: n`, `F/U: n` (follow-ups), `Meet: n` (meetings) — plus the relative time of the last call (*Never / 5m ago / 3d ago …*).

**Archived note:** the Archived tab deliberately excludes Closed Won — won deals live in their own tab and in Files.

### 6.3 Adding leads

**Add Lead** (top-right of the Dial Queue):

1. Fill **Name** and **Phone** (exactly 10 digits). Company, alternate phone, email, address, pincode are optional.
   - Entering a **pincode** auto-fills city/state.
   - Typing a **GST** auto-derives **PAN** (valid GSTIN format required).
2. **Lead Source** (defaulted): *Udyam Capital*, *Self* (you), or *Partner*.
   - Partner ⇒ choose the **partner** (required).
   - Otherwise choose the **database** (required).
3. **Priority** and other fields as needed. Click **Create Lead**.

**Excel import** (top-right **Import** button; open to all CRM users):

1. **Select Database** → **Next**. (Import requires a database; create one first if needed.)
2. **Download sample format**, fill it in, then **click to upload** your .xlsx.
   - Required columns: `name`, `phone`. Phone must be 10 digits; duplicates are skipped. `priority` ∈ very high / high / medium / low (default medium); `status` ∈ the 11 lead statuses (default new); `sourceType` ∈ udyam / self / partner (partner requires a matching partner name).
   - **No preview step** — the import runs on upload. Rows with errors are skipped and listed as `Row N: message`; the rest import.
3. You'll see **N leads imported** or the list of row errors. Click **Done**.

### 6.4 The lead detail panel

Clicking any lead opens the **Lead Detail** modal. It has three columns.

**Left — Contact**
- Phone, Alt phone, email, company, industry, GST/PAN, address. Click **View More / Show Less** to expand the full set.
- ✏️ (pencil, admin/manager) — edit everything in place: contact info, priority, database, source (including partner).
- If the lead is Closed Won, a **Converted Lead** card appears with **View File** — jumps straight to its file in Conversions → Files.

**Call Activity** (unless the lead is Closed Won)
- **Start Call** → the timer runs. **End Call** logs the call automatically (count + cumulative talk time). There is no separate "log call" button — the timer *is* the log.
- **Status** dropdown — change the funnel stage right here, or click **Closed Won** to convert the lead (see below).
- Tiles show **Calls**, **Last** call time, and the live **Timer**.

**Middle — Schedule**
- Shows your next **Follow-up** or **Meeting** with date/time (meetings show Virtual/Physical type, the link if any, and its status: scheduled / done / canceled).
- **Create Schedule** → choose **Follow-up call** or **Meeting**, pick date & time (meetings: **Virtual** with an optional link, or **Physical** with an optional venue). Scheduling a follow-up **replaces** any pending meeting and vice-versa. Status auto-flips to *Callback scheduled* or *Meeting scheduled*.

**Activity Trail** — counts and a reverse-chron list of your follow-ups and meetings, plus a **Follow-ups / Meetings** tally.

**Right — Notes**
- Newest-first timeline. **Add a note…** at the bottom; Enter-free — just click **Add**.
- Edit/delete icons appear on hover; **only the note's author can edit or delete their own notes** (not even admins).

**Delete lead** — red trash (admin/manager). Double-confirmation; permanently deletes the lead.

**Status changes** — pick any of the 11 statuses from the dropdown. Picking **Closed Won** doesn't save straight away — it opens:

> **Convert Lead** — shows the lead's name/company/phone, an optional **Loan Product** picker (defaults to *No product yet — set it later in Files*), and an optional note. Confirming marks the lead Closed Won, creates its **File**, and notifies the team.

### 6.5 Deep links

Many screens navigate into the dial queue with a pre-opened lead, e.g. `/crm/dial?leadId=…`. You'll land with that lead's panel open. The same trick works for the Files list.

### 6.6 The 11 lead statuses

| Status | Meaning |
|---|---|
| `new` | Fresh lead, not attempted |
| `attempted` | Tried to reach, no answer yet |
| `connected` | Two-way contact established |
| `interested` | Showed interest |
| `callback_scheduled` | Call rescheduled at their request |
| `meeting_scheduled` | Meeting booked |
| `not_interested` | Dead for now → Archived |
| `not_reachable` | Unreachable → still callable |
| `do_not_call` | Opted out → Archived |
| `closed_won` | Won → auto-creates a File |
| `closed_lost` | Lost → Archived (still callable, incl. partner leads) |

Priorities are **Very High / High / Medium / Low**.

---

## 7. Databases

**Where:** CRM → **Databases**

Databases are named collections of leads (e.g. *"Q3 Outreach"*), created per campaign and shared with chosen teammates.

**Create / edit** (admin/manager, or the creator):
- **Database Name** * and **Purpose / Goal** * are required.
- **Description** optional.
- **Give Access To** — toggle chips of teammates who can see the leads (you're pre-selected and can't remove yourself).

**What a card shows** — name, purpose pill, description, creation date, lead count, and a member strip of avatars. Tap a card to open its **leads panel**:
- Search leads inside the database.
- Each lead shows name, priority, phone, company, status — click to open it in the Dial Queue.
- **Import leads** (admin/manager) — same 3-step Excel import as the Dial Queue, pre-scoped to this database.

**Delete** — "This cannot be undone." If the database contains leads, tick **Also delete all N leads**; unticked, the leads are kept and simply unassigned from the database.

**Importing via sample** — use **Download sample format** on the import dialog. Common row errors: missing name, bad phone, bad email/pincode/GST, unknown partner name.

---

## 8. Channel Partners

**Where:** CRM → **Channel Partners**

Partners are companies, individuals, or CAs/CA firms who refer leads to us. Partners track their own referred leads, agreements, and field visits.

**Header buttons** (admin/manager): **Import** (bulk partners from Excel) and **New Partner**.

**Toolbar** — search ("company, person, phone, email, PAN, GST…") with 350 ms debounce, and a **CA/CA firm only** toggle.

**Card** shows the partner name, type (Company/Individual), CA badge, phone/email, lead count, and agreement status. Cards paginate 12 per page (**Previous/Next**).

**Detail** (click a card):
- Contact persons, PAN/GST chips (PAN auto-fills from a valid GST when typed).
- **Agreement** row — a link to the signed agreement (PDF/DOC/JPG/PNG/WEBP, max 10 MB), or *"Agreement signed — no file uploaded"*, or *"No agreement signed"*.
- **Leads given by this partner** — searchable list; click a lead to open its file (`/crm/files?leadId=…`).
- Buttons: **Schedule a visit**; **Import** leads (Excel or quick-paste); **Add Lead**.

**Add Lead (quick paste)** — paste lines like `Rahul Sharma, 9876543210, Acme Corp` (tab/semicolon/comma separated). A live preview flags rows with issues; you **must pick a Product** before adding. Leads are created as **Closed Won**, attributed to the partner, and appear in **Files**.

**Import leads (Excel)** — like the quick add, every row is linked to this partner, marked Closed Won, with a per-partner sample download (filename mentions the partner). An optional fallback **Product** applies to rows without one.

**New / Edit Partner** — type (Company/Individual), person name, phone (10 digits), email, GST/PAN, purpose, description, **Is CA / Is CA firm?**, **agreement signed?** + optional upload. Deleting a partner keeps their referred leads (unlinked) — only the partner and agreement file are removed.

**Bulk import partners** — same pattern: sample download → upload → row-level errors reported; nothing is previewed.

**Schedule a visit** (from the detail modal) — pick a date, choose a slot (**Morning** ⇒ 10:00, **Afternoon** ⇒ 13:00, **Evening** ⇒ 16:00) — or switch to **Set Custom Time** — and submit. The visit is created and shows up in **Field Visits**.

---

## 9. Conversions → Files

When a lead is Closed Won, FlowDesk creates a **File** — the deal's checklist, workflow, and outcome tracker. "Conversions" in the sidebar = this whole feature.

### 9.1 Files list

**Where:** CRM → Conversions → **Files**

- **4 stat cards** (click to filter): **All / In Process / Sanctioned / Lost**.
- **Search** by lead, company, or phone. **Product** selector (including *No product assigned*). **Amount** filter: pick a unit (**Lakhs** or **Crores**) and optionally a min/max range. **Added from / Added to** — filters by conversion date.
- **Clear filters** appears whenever any filter is set.
- Each row shows: company/lead, product (or amber **Set product**), ₹ amount, **progress** (current stage + `done/total` + bar), status badge, conversion date, and a **Dial** shortcut back to the Dial Queue.
- *"This lead doesn't have a file yet"* means the lead hasn't been converted — flip it to Closed Won in the Dial Queue first.

### 9.2 File detail — the 4 checkpoints

Open a file (click its row or use **Open File** from anywhere). The left rail shows **Workflow**: overall % and the 4 stages. Click any stage to jump to its card.

**1. In Process** — the document checklist (built from the lead's product):
- Each required doc has a one-click status chip (click to advance: Pending → Received → Verified…) or the ▾ menu to pick a specific status.
- Statuses colored by the tenant-wide vocabulary (defaults: Pending, Received, Verified, Rejected, Not Applicable — *counts as done* = Verified & Not Applicable).
- All required docs resolved ⇒ checkpoint completes.

**2. Proposal to Bank** — three fixed items: **Proposal prepared** → **Proposal submitted to bank** → **Bank acknowledgement received**. Tick them off in order.

**3. Clarifications** — bank queries. Add notes (they keep this stage open until every one is resolved), or confirm **No clarifications needed**. A cleared checkpoint can be reopened with **Undo**.

**4. Finalizing** — four fixed items: **Final approval received** → **Sanction letter received** → **Loan agreement signed** → **Disbursement completed**.

**Sanctioning** — when everything is done (or you're satisfied), in the Finalizing card: **Mark Sanctioned** (confirm inline). The file goes green, the lead stays Closed Won.

**Marking lost** — **Mark lost** opens a reason chooser (Not eligible / Customer declined / Better offer elsewhere / Documents incomplete / Bank rejected / Duplicate lead, or free text). The file goes Lost — and the lead flips to **Closed Lost** so it's callable again in the Dial Queue.

**Reopen** — on a Sanctioned or Lost file (admin/manager): **Reopen** puts it back In Process. Reopening a Lost file returns the lead to `connected` (if it had calls) or `attempted`.

**Other essentials**
- **Product** — changing it rebuilds the checklist, keeping same-name documents at their current status.
- **File amount** — open to everyone, not just managers. Number + Lakhs/Crores.
- **Internal notes** — private file notes (admin/manager).
- **Activity timeline** — everything that ever happened on the file, newest last.
- **Delete file** — admin only, irreversible.

### 9.3 Conversion Overview

**Where:** CRM → Conversions → **Conversion Overview**

Month-scoped report for the team (admins see **Management view**, managers **Team report**, members **My report**):

- **Month** picker with ←/→ navigation and a **This month** shortcut. Admins/managers: **Team member** dropdown scopes everything to one person.
- **7 KPI cards** vs. previous month (touched leads, files opened, sanctioned, lost, calls, notes, active members) — each with a delta badge.
- **Daily output** chart (calls / files / sanctions per day), **conversion funnel**, **source breakdown** (by database / partner / lead source), **team performance** table (sortable, click a row to open that member's report), **leads processed** list (**Open** → file, or **Open lead** → dial queue), and a searchable **activity history**.
- **Export Excel** — a 5-sheet workbook (summary, team, sources, processed leads, history) named `conversion-overview-<month>[-<member>].xlsx`.

### 9.4 Docs Structure *(admin/manager only)*

**Where:** CRM → Conversions → **Docs Structure**

Two tabs:
- **Products & Documents** — the loan product catalog with each product's required-document list. Adding/removing/reordering documents, renaming, activating/deactivating. Saving syncs all in-process files for that product (adds new docs, removes deleted ones unless already worked on, flags removed-from-template docs struck-through).
- **Document Statuses** — the tenant-wide doc vocabulary: name, color, order, **Default** (auto-applied to new docs), **Counts as done** (drives progress), **Active/Inactive**, reorder, delete (blocked while in use or if it'd be the last active status).

---

## 10. Schedule

**Where:** `/crm/schedule` (not in the sidebar; also opened via **Schedule** on a lead)

The work queue of follow-ups and meetings, grouped by urgency: **Overdue / Today / Tomorrow / This Week / Later**.

- Tabs: **All / Meetings / Follow-ups** (with counts).
- Filters: search, status, date chips (Overdue/Today/Tomorrow/This Week/Later), **Custom range**, reset.
- Meeting rows: **Completed** (pick outcome + notes), **Reschedule** (new date/time + reason), **Cancel**.
- Follow-up rows: **Completed**, **Dismiss**.
- Sorting is by date ascending; **pagination only appears past 100 items**.

> Tip: creating a schedule replaces any pending follow-up/meeting of the other type on the same lead.

---

## 11. CRM Summary

**Where:** Reports → **CRM Summary**

A period performance report — **Weekly** (Mon–Sun), **Monthly**, or **Yearly** — with ←/→ navigation and **Today**. Admins/managers can scope to one teammate or **All Users**; members see only themselves.

**On-screen:** Leads Total / Contacted / Won / Conversion Rate, Calls (count + duration), Meetings; an **11-status breakdown**; **Field Visit Reports** (totals, by outcome, by employee); a **CRM Activity** chart; and a **Period Breakdown** table.

**Export Excel** — filename `crm_reports_<scope>_<date>.xlsx`. The workbook contains 9 sheets, including **Telecaller Performance** (ranked caller table — this exists *only* in the Excel file, not on screen), **Database Performance**, **Call Activity Log** (up to 10,000 rows), **Daily Activity Log** (up to 2,000), **Conversion Funnel**, **Trend Data**, and **Field Visit Reports**.

---

## 12. CRM Logs

**Where:** Reports → **CRM Logs**

A chronological feed of CRM actions (imports, creates, status changes, deletions…). "{total} total entries" at the top, newest first, always the 100 most recent. Search matches the **action text** only; filter by entity type (**Databases / Leads / Partners**). Click an entry with metadata to expand details (name, phone, company, status change, call count, changed fields, import counts/errors…). **No export, no pagination beyond the top 100.**

---

## 13. Field Visits

**Where:** CRM → **Field Visits**

Geo-tagged visits with a selfie + GPS check-in, followed by a remarks/outcome step after check-out. Members see their own visits; admins/managers see everyone plus three extra tools (**Live Map**, **Route Planner**, all filters).

### 13.1 The list

Card view / Timeline view toggle; search (client, employee, notes); status & outcome filters; "Remarks pending" badge on checked-out visits missing remarks.

**Schedule a visit** (all roles): pick a lead (search, or **Create Quick Lead** inline), choose date & time ⇒ toast *"Visit scheduled"*. Non-admins can only schedule for themselves; managers/admins can assign to someone else.

**Visit detail rows** show: scheduled time, check-in/out times, geo-fence status (admin/manager), tracking window, expenses count, remarks, and a **Dial** link to the lead.

### 13.2 Check-in — selfie + GPS

**Check In** on a scheduled visit (or from a fresh selection):

1. **Select Lead** — search, or **Create Quick Lead**.
2. **Selfie** — **Open Camera** (front/back flip) → shutter → **Retake** / **Use This**. GPS is fetched simultaneously; your address is reverse-geocoded (OpenStreetMap). GPS must succeed — the button stays disabled otherwise (India bounds only: lat 6–37, lng 68–98; accuracy ≤ 1000 m).
3. **Confirm Check-In** — the visit flips to *checked in*.

### 13.3 During the visit

- Your location pings every ~30 s (plus a live watch) while checked in.
- **Geo-fence** — if you stray more than the tenant limit (default **100 m**) from your check-in point, the visit flags **⚠ Breached** and admins/managers get a toast (*"Geo-fence breached by …"*). The breach flag is sticky.
- **Tracking lost** — if no ping arrives for 5 minutes, admins/managers see *"Tracking lost — GPS/internet off"* on the Live Map (restored automatically on the next ping).

### 13.4 Check-out

**Check Out** on the visit card — one click, done. (A richer check-out form — outcome, notes, signature — exists but is not currently wired into the UI; use **Add Remarks** afterwards for outcomes.)

### 13.5 After the visit — Remarks

**Add Remarks / Edit Remarks** (own visits, or any as admin/manager):

- **Outcome** * — **Success** (completed) / **Rescheduled** (pick new date & time — a fresh follow-up visit is auto-created) / **No Contact** / **Met Other** (person's name, contact, outcome).
- **Remarks** * — free text.
- The note is copied onto the lead's timeline in the Dial Queue automatically.

### 13.6 Live Map *(admin/manager)*

**Live Field Visit Tracking** — one card per employee currently checked in: avatar, check-in time, client details, mini live map (OpenStreetMap embed, with a Google Maps link), and coordinate readout. Geo-breach and tracking-loss states are highlighted red/amber. **Refetch Locations** forces a refresh.

### 13.7 Route Planner *(admin/manager)*

**Route Planner** — pick an employee ⇒ their scheduled visits, sorted by `visitOrder`. Reorder with ▲/▼ (card view) or timeline view; **Save Route Order** renumbers the stops. **Schedule Visit** assigns a new visit to that employee. *(Note: despite the name, it reorders manually — it does not compute an optimal path.)*

### 13.8 Field-visit data in other screens

Visit totals/outcomes/by-employee appear in **CRM Summary** and as the **Field Visits** card on the **Overview** dashboard.

---

## 14. Real-time behavior

The CRM uses live socket updates — you never need to refresh manually:

- Lead created/updated/deleted → queue and lists refresh.
- Converted files, doc statuses, loan products → Files and Overview refresh.
- Field-visit events → list, Live Map, and toasts update.

Polling backstops exist on Partners (10 s), Files (10 s), Conversion Overview (20 s). If something looks stale, wait a second — or hit **Refresh**.

---

## 15. Common workflows

**"Work my calling queue"** — Dial Queue → pick a tab → search/filter → open a card → **Start Call** → log talk → set status → add note → **Create Schedule** for the follow-up.

**"Add a fresh lead from a campaign spreadsheet"** — Databases → create/select the database → **New Database** with members → open it → **Import leads** → upload the filled sample → check row errors.

**"Partner sent us 50 leads"** — Channel Partners → open the partner → **Add Lead** (paste) or **Import** (Excel) → pick the product → done; they appear in **Files** as Closed Won.

**"Close a deal"** — Dial Queue → lead → status **Closed Won** → Convert Lead (pick product) → Files → In Process docs → tick Proposal items → clear Clarifications → tick Finalizing items → **Mark Sanctioned**.

**"Visit a client outdoors"** — create/schedule the visit (or check in ad hoc) → at the site, **Check In** (selfie + GPS) → talk → **Check Out** → **Add Remarks** with the outcome.

---

## 16. FAQ & troubleshooting

**I can't see the CRM / some sections are missing.** Your account's allowed tabs are set by the admin — ask them to grant the CRM tabs. (Docs Structure additionally requires Manager/Admin.)

**The check-in button is disabled.** GPS hasn't resolved yet, or the fix failed. Enable location permission for the browser/desktop app and use **Recheck Location**. Outside India, check-in is rejected by design.

**My import skipped rows.** Open the red error list — each line is `Row N: reason` (10-digit phone, duplicate phone, bad email/GST, unknown partner…). Fix just those rows and re-import; already-imported rows are skipped as duplicates automatically.

**A lead is missing after conversion.** It's not missing — flip the Dial Queue tab to **Closed Won**, or open **Files**.

**Saving a product shows old checklists.** Saving *does* re-sync in-process files for that product; retry the **Save changes** button and check the toast for **"checklist updated on N file(s)"**.

**Conversion Overview shows odd numbers.** KPIs are month-scoped and compare against the *previous* month — the banner below the cards says so. Use the **Month** picker to check other months.

**I lost my edits in Lead Detail.** Changes save instantly per action — notes, calls, statuses all persist immediately. Only the contact **Edit** block needs **Save Edits**.

**Files seem to ignore "Added from/to".** They filter on the *conversion* date, not creation date — that's intended.

---

## 17. Glossary

| Term | Meaning |
|---|---|
| **Lead** | A person/company we might lend to |
| **Database** | A shared named collection of leads (campaign) |
| **Funnel stage** | One of the 11 lead statuses |
| **Closed Won** | Lead converted → auto-creates a File |
| **File / Case File** | The deal's checklist & stages after conversion |
| **Product** | A loan product (e.g. *Home Loan*) with a required-document template |
| **Checkpoint** | One of the 4 file stages: In Process, Proposal to Bank, Clarifications, Finalizing |
| **Doc Status** | Tenant-wide vocabulary for document state; *Counts as done* drives progress |
| **Sanctioned** | File finished successfully (status `closed`) |
| **Partner** | A company/individual/CA who refers leads |
| **Quick Add** | Paste-from-Excel lead creation in the partner modal |
| **Geo-fence** | Distance limit from check-in point (default 100 m) for visits |
| **Tracking lost** | No GPS ping for 5 min during an active check-in |
| **Conversions** | The sidebar group for everything after the win |
