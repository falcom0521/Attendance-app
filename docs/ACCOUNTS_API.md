# Qlink Accounts Package: Backend API Specification

Version 1.0 · For the backend developer · Source of truth for BRD v1.0 (Qlink Accounts Package)

Sign-in, companies, users, company modules and Time Management are specified in [PLATFORM_TIME_API.md](PLATFORM_TIME_API.md), which shares the conventions in section 2.

The frontend is already built against an in-memory mock of this API (`src/services/mock/accounts/`). Every endpoint below maps to one mock function, and the mock contains the exact business rules the backend must enforce. When a rule here and the mock disagree, raise it; do not silently pick one.

---

## 1. How integration works

1. Implement the endpoints in this document.
2. In the frontend, replace each mock function body with an `apiClient` call (`src/lib/axios.ts`). Page components and hooks do not change.
3. Convert money and quantities at that boundary (see 2.4): the frontend works in integer fils internally, the API speaks decimal strings.

| Mock module (frontend) | API resource |
|---|---|
| `setup.service.ts` → `chartService` | `/accounts/chart` |
| `setup.service.ts` → `customerService`, `vendorService` | `/accounts/customers`, `/accounts/vendors` |
| `setup.service.ts` → `itemService` | `/accounts/items` |
| `setup.service.ts` → `jobService` | `/accounts/jobs` |
| `setup.service.ts` → `seriesService`, `accountsSettingsService` | `/accounts/series`, `/accounts/settings` |
| `sales.service.ts` | `/accounts/quotations`, `/invoices`, `/delivery-notes`, `/credit-notes`, `/receipts` |
| `ledger.service.ts` | `/accounts/ledger/*` |
| `module.service.ts` | `/platform/companies/{id}/modules` |

Frontend status: Sales, Inventory (items, item ledger) and Accounting (chart, journal register, trial balance, account ledger, number series, settings) are built. Purchases, Banking, Journal/Contra vouchers, Stock adjustments, Reports and Migration are specified here so the backend can be built in parallel; their screens follow.

---

## 2. Conventions

### 2.1 Base URL and auth
- Base: `/api/v1`
- Every request carries `Authorization: Bearer <JWT>`.
- The token identifies the user, their role and their `company_id`. **Never accept `company_id` from the request body or query for tenant scoping.** Every Accounts table is filtered by the caller's company.

### 2.2 Roles and permissions
| Permission | Meaning | Roles today |
|---|---|---|
| `accounts:view` | Read any Accounts screen | ADMIN |
| `accounts:manage` | Create, post and cancel documents | ADMIN |
| `accounts:viewMargin` | See cost, margin and average cost | ADMIN |
| `accounts:setup` | Chart of accounts, number series, settings, period lock | ADMIN |

A future `ACCOUNTANT` role is expected. Keep permissions data-driven so a role can be added without code changes.

Super Admin roles do not use Accounts. `SUPER_ADMIN_VIEWER` is read-only everywhere: every non-GET request returns `403 READ_ONLY_ACCOUNT`.

### 2.3 Module and feature gate
Every Accounts request checks the caller's company subscription (section 3.2):

| Path prefix | Required feature |
|---|---|
| any `/accounts/*` | module `accounts` enabled |
| `/quotations`, `/invoices`, `/delivery-notes`, `/credit-notes`, `/receipts`, `/customers` (writes) | `accounts.sales` |
| `/bills`, `/purchase-returns`, `/vendor-payments`, `/vendors` (writes) | `accounts.purchases` |
| `/bank-*`, `/contras` | `accounts.banking` |
| `/chart` (writes), `/journals`, `/series`, `/settings`, `/ledger/entries`, `/ledger/trial-balance` | `accounts.accounting` |
| `/items` ledger, `/stock-adjustments` | `accounts.inventory` |
| `/reports/*` | `accounts.reports` |

Masters (customers, vendors, items, jobs, chart) are **readable** whenever the module is on, because every document form needs them.

Failure: `403` with `code: "FEATURE_DISABLED"` and message `"<Feature> is not enabled for your organisation. Contact your administrator."` The frontend shows this message as is.

### 2.4 Money, quantities, dates
- Currency is KWD only. No currency field anywhere.
- **Amounts are JSON strings with exactly 3 decimals**: `"1234.500"`. Negative: `"-12.000"`.
- **Quantities are JSON strings with up to 3 decimals**: `"1.5"`, `"3000"`.
- Database: `NUMERIC(18,3)` for amounts and quantities. Never floats.
- Rounding: every line amount = `round_half_up(qty × rate, 3)`. Document totals are the sum of rounded line amounts.
- Average cost per unit is stored at 3 decimals; stock value = `round_half_up(qty × avg_cost, 3)`.
- Dates: `YYYY-MM-DD` (Asia/Kuwait business date). Timestamps: ISO 8601 UTC.

### 2.5 Errors
```json
{ "message": "Not enough stock of QL-CAM-4MP (Hikvision 4MP Dome Camera): 30 pcs available, 100 needed",
  "code": "INSUFFICIENT_STOCK",
  "fields": { "lines[0].qty": "..." } }
```
| HTTP | When |
|---|---|
| 400 | Validation failed (`fields` optional) |
| 401 | Missing or invalid token |
| 403 | `READ_ONLY_ACCOUNT`, `FEATURE_DISABLED`, `FORBIDDEN` |
| 404 | Not found **or belongs to another company** (never reveal other tenants' ids) |
| 409 | Business conflict: duplicate code, period locked, already posted, has payments, etc. |

`message` must be a complete sentence a user can act on; the frontend shows it in a toast. The mock's messages are the reference wording.

### 2.6 Transactions and concurrency
- Every write runs in **one database transaction**. Posting a document writes the document, its journal entry, stock movements, item cost changes, allocations and the next number atomically. Any failure rolls everything back.
- **Number series** are allocated inside that transaction with `SELECT ... FOR UPDATE` on the series row, so numbers are gapless and never duplicated.
- Stock checks lock the affected item rows (`FOR UPDATE`) to stop two invoices overselling.
- Optional: accept `Idempotency-Key` on POST endpoints that post documents.

### 2.7 Lists
List endpoints return `{ "data": [...], "total": n, "page": p, "pageSize": s }` and accept `page`, `pageSize` (default 50, max 200), `search`, `sortBy`, `sortDir`. The mock returns plain arrays; the frontend adapter will unwrap `data`.

### 2.8 Audit
Every write logs to the platform activity log: user, action (`CREATED`, `UPDATED`, `DELETED`, `CANCELLED`), module `Accounts`, target (e.g. `Invoice INV-00042`), details, company. Cancellation reasons are stored on the document and in the log.

---

## 3. Platform prerequisites

### 3.1 Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{ email, password }` → `{ token, user }`. Reject inactive users, and users whose company or sub-company is inactive (`Your organisation is inactive. Contact your administrator.`). |
| GET | `/auth/me` | Current user, used on reload |
| POST | `/auth/logout` | Invalidate the token |

`user`: `{ id, email, firstName, lastName, role, companyId, companyName, subCompanyId, subCompanyName, isActive }`.

### 3.2 Company modules
| Method | Path | Who |
|---|---|---|
| GET | `/platform/companies/{companyId}/modules` | Super Admin roles (any company); company users (own company only, else 404) |
| PUT | `/platform/companies/{companyId}/modules` | `SUPER_ADMIN` only |

Body / response:
```json
{
  "time":     { "enabled": true,  "features": { "time.requests": false } },
  "accounts": { "enabled": true,  "features": {} }
}
```
- A feature is on when its module is `enabled` and the feature is not explicitly `false`. Missing feature keys mean on.
- Feature keys: `time.attendance`, `time.requests`, `time.leaves`, `time.reports`, `time.devices`, `accounts.sales`, `accounts.purchases`, `accounts.banking`, `accounts.accounting`, `accounts.inventory`, `accounts.reports`.
- New companies default to Time on, Accounts off. Qlink (`company-006` in the mock) has Time off, Accounts on.
- Log every change with a readable diff (e.g. `Requests off · Devices off`).

---

## 4. Data model

All tables have `id` (UUID or prefixed string), `company_id` (FK, indexed, part of every query), `created_at`, `created_by`. Codes and numbers are unique **per company**, case-insensitive.

| Table | Key columns |
|---|---|
| `acc_settings` | `allow_negative_stock bool default false`, `ageing_buckets int[] default {30,60,90}`, `lock_date date null`, `fiscal_year_start_month int default 1` |
| `acc_number_series` | `doc_type`, `label`, `prefix`, `next_number`, `padding`; unique (`company_id`,`doc_type`); unique prefix per company |
| `acc_accounts` | `code`, `name`, `type` (ASSET, LIABILITY, EQUITY, INCOME, EXPENSE), `parent_id`, `is_group`, `system_key` (nullable, unique per company), `is_bank`, `is_cash`, `is_trading`, `bank_name`, `bank_account_number`, `iban`, `status` |
| `acc_customers`, `acc_vendors` | `code`, `name`, `contact_person`, `phone`, `email`, `address`, `registration_no`, `payment_terms_days`, `opening_balance`, `status` |
| `acc_items` | `code`, `name_en`, `name_ar`, `kind` (STOCK, SERVICE), `uom`, `purchase_price`, `selling_price`, `opening_qty`, `opening_rate`, `stock_qty`, `avg_cost`, `status` |
| `acc_jobs` | `code`, `name`, `customer_id`, `status` (OPEN, CLOSED) |
| `acc_journal_entries` | `date`, `doc_type`, `source_id`, `number`, `narration`, `reversal_of` |
| `acc_journal_lines` | `entry_id`, `account_id`, `debit`, `credit`, `customer_id`, `vendor_id`, `job_id`, `memo`, `cleared_on date null` (bank reconciliation) |
| `acc_stock_movements` | `item_id`, `date`, `doc_type`, `source_id`, `number`, `qty` (signed), `unit_cost`, `party_name` |
| `acc_quotations` + `acc_quotation_lines` | header: `number`, `customer_id`, `date`, `valid_until`, `job_id`, `reference`, `notes`, `total`, `status`, `invoice_id` |
| `acc_sales_invoices` + lines | `number` (null while draft), `customer_id`, `date`, `due_date`, `job_id`, `reference`, `notes`, `total`, `paid`, `status`, `quotation_id`, `posted_at`, `cancelled_at`, `cancel_reason` |
| `acc_delivery_notes` + lines | `number`, `invoice_id`, `customer_id`, `date`, `delivery_address`, `notes` |
| `acc_credit_notes` + lines | `number`, `customer_id`, `invoice_id`, `date`, `restock`, `job_id`, `total`, `allocated`, `status` |
| `acc_receipts` | `number`, `customer_id`, `date`, `method` (CASH, BANK), `account_id`, `amount`, `reference`, `notes`, `status` |
| `acc_allocations` | `payment_type` (RECEIPT, CREDIT_NOTE, VENDOR_PAYMENT, PURCHASE_RETURN), `payment_id`, `document_type` (INVOICE, BILL), `document_id`, `amount` |
| `acc_purchase_bills`, `acc_purchase_returns`, `acc_vendor_payments` | mirror of the sales side (section 7) |
| `acc_journals` + lines, `acc_contras`, `acc_stock_adjustments` + lines | section 8 |
| `acc_bank_reconciliations` | `account_id`, `statement_date`, `statement_balance`, `status` |
| `acc_import_batches` | section 10 |

**Document lines** (`*_lines`): `item_id`, snapshot columns `item_code`, `name_en`, `name_ar`, `uom` (copied at save so later item edits never change old documents), `qty`, `rate`, `amount`, `unit_cost` (internal), `est_unit_cost` (quotations only, internal).

`paid` and `allocated` may be stored for speed but must always equal the sum of live allocations; recompute inside the posting transaction.

### 4.1 Seeded chart (per new Accounts company)
Seed the chart, number series and settings when Accounts is first enabled. The mock's seed (`seed.ts`) is the reference: codes 1000 to 5260 with these **system accounts** (cannot be deleted, type cannot change, cannot be deactivated):

| system_key | Code | Account |
|---|---|---|
| CASH | 1110 | Cash in Hand (`is_cash`) |
| RECEIVABLES | 1130 | Accounts Receivable |
| INVENTORY | 1140 | Inventory |
| PAYABLES | 2110 | Accounts Payable |
| RETAINED_EARNINGS | 3200 | Retained Earnings |
| OPENING_EQUITY | 3300 | Opening Balance Equity |
| SALES | 4100 | Sales (trading) |
| SALES_RETURNS | 4110 | Sales Returns (trading) |
| SERVICE_INCOME | 4200 | Installation & Service Income |
| COGS | 5100 | Cost of Goods Sold (trading) |
| PURCHASES_EXPENSE | 5110 | Direct Job Expenses (trading) |
| STOCK_ADJUSTMENT | 5120 | Stock Adjustments (trading) |

Default series: `QT-` Quotation, `INV-` Sales Invoice, `DN-` Delivery Note, `SR-` Sales Return / Credit Note, `PB-` Purchase Bill, `PR-` Purchase Return, `CR-` Cash Receipt, `CP-` Cash Payment, `BR-` Bank Receipt, `BP-` Bank Payment, `JV-` Journal, `CV-` Contra, `SA-` Stock Adjustment, `OB-` Opening. Padding 5 (`INV-00042`). Prefixes to be confirmed by Qlink (BRD 5.3).

---

## 5. The posting engine (core rules)

Implement once, reuse for every document. Mirrors `engine.ts`.

**post(entry)**
- Reject if `date <= settings.lock_date` (`409 PERIOD_LOCKED`: `The books are locked up to YYYY-MM-DD. Choose a later date.`).
- Drop zero lines. Need at least 2 lines.
- No negative amounts; a line has a debit or a credit, not both.
- Target accounts must exist, be active, and not be groups.
- **Sum of debits must equal sum of credits** exactly, else `400 UNBALANCED`. Add a DB-level check too (deferred constraint or trigger).

**reverse(source_id)**: for each original entry of a document, post an equal and opposite entry dated `max(today, original date)`, `reversal_of = original.id`, narration `Cancelled: ...`. Never delete or edit posted entries.

**Stock: weighted average cost**
- `stock_in(item, qty, unit_cost)`: `new_avg = (stock_qty × avg_cost + qty × unit_cost) / (stock_qty + qty)`, rounded to 3 decimals; `stock_qty += qty`; write a movement.
- `stock_out(item, qty)`: if `!allow_negative_stock && stock_qty < qty` → `409 INSUFFICIENT_STOCK`. Cost leaves at the current `avg_cost`; returns that cost per unit; `stock_qty -= qty`; write a movement.
- `stock_out_at_cost(item, qty, unit_cost)` (reversing a goods receipt): removes that value and re-averages the remainder.
- SERVICE items never move stock.

**Payment status** (invoices and bills, computed on read):
`PAID` if `paid >= total`; else `OVERDUE` if `due_date < today`; else `PARTIAL` if `paid > 0`; else `UNPAID`. Drafts report `DRAFT`, cancelled `CANCELLED`.

---

## 6. Sales endpoints (frontend built)

All under `/api/v1/accounts`.

### 6.1 Customers
| Method | Path | Notes |
|---|---|---|
| GET | `/customers?search=&status=` | Each row `{ party: Customer, balance }`. `balance` = Receivables debit minus credit for this customer (what they owe). |
| GET | `/customers/{id}` | `{ party, balance }` |
| POST | `/customers` | Body below |
| PUT | `/customers/{id}` | Same body; `status` allowed |

```json
{ "code": "C-0005", "name": "Al Mulla Real Estate", "contactPerson": "...", "phone": "+965 ...",
  "email": "...", "address": "...", "registrationNo": "CR-331045", "paymentTermsDays": 30,
  "openingBalance": "1250.000", "status": "ACTIVE" }
```
- `code` unique (`409 DUPLICATE_CODE`: `Customer code "C-0005" is already in use`).
- **Opening balance** posts an `OPENING` entry dated at the cut-over (the date of the company's opening entry): Dr Receivables (customer) / Cr Opening Balance Equity. Changing it later posts only the difference.

Vendors: identical at `/vendors` with Payables, credit-normal (balance = what we owe), opening Cr Payables (vendor) / Dr Opening Balance Equity.

### 6.2 Items
| Method | Path | Notes |
|---|---|---|
| GET | `/items?search=&kind=&status=` | Search matches code, English name and Arabic name |
| POST | `/items` | Body below |
| PUT | `/items/{id}` | Opening stock not editable; `kind` cannot change once the item has movements |
| GET | `/items/{id}/ledger` | Section 9.3 |

```json
{ "code": "QL-CAM-4MP", "nameEn": "Hikvision 4MP Dome Camera", "nameAr": "كاميرا قبة هيكفيجن 4 ميجابكسل",
  "kind": "STOCK", "uom": "pcs", "purchasePrice": "18.500", "sellingPrice": "27.000",
  "openingQty": "40", "openingRate": "18.500", "status": "ACTIVE" }
```
- `nameAr` required and must contain Arabic script; store as UTF-8.
- Opening stock (create only): stock_in at `openingRate`, post Dr Inventory / Cr Opening Balance Equity at the cut-over date.
- Response includes `stockQty`, `avgCost` (omit `avgCost` and `purchasePrice` for users without `accounts:viewMargin`).

### 6.3 Jobs
`GET /jobs`, `POST /jobs`, `PUT /jobs/{id}` with `{ code, name, customerId?, status: OPEN|CLOSED }`. Closed jobs cannot be put on new documents (`409 JOB_CLOSED`).

### 6.4 Quotations (BR-SAL-02)
| Method | Path | Notes |
|---|---|---|
| GET | `/quotations?customerId=&status=&search=` | |
| GET | `/quotations/{id}` | |
| POST | `/quotations` | Numbered immediately (QUOTATION series). No ledger posting. |
| PUT | `/quotations/{id}` | Not when `CONVERTED` |
| POST | `/quotations/{id}/status` | `{ "status": "SENT" | "ACCEPTED" | "REJECTED" | "DRAFT" }` |
| POST | `/quotations/{id}/convert` | Creates a **draft** invoice; returns it |

Body (shared by quotations and invoices, `SalesDocInput`):
```json
{ "customerId": "...", "date": "2026-12-11", "dueDate": "2027-01-10", "jobId": null,
  "reference": "PO-7781", "notes": "...",
  "lines": [ { "itemId": "...", "qty": "10", "rate": "27.000" } ] }
```
For quotations `dueDate` is the valid-until date. Each line stores `estUnitCost` = item `avg_cost` (stock) or `purchase_price` (service) at save time, for job costing.

Convert: copies customer, job, notes and lines (re-snapshotting names), `reference` = quotation reference or its number, `date` = today, `due_date` = today + customer terms. Quotation → `CONVERTED`, `invoice_id` set. Rejected or already converted → 409.

### 6.5 Sales invoices (BR-SAL-03, 04, 05)
| Method | Path | Notes |
|---|---|---|
| GET | `/invoices?customerId=&jobId=&status=&search=&from=&to=` | `status` matches either doc status or payment status |
| GET | `/invoices/{id}` | Includes computed fields below |
| POST | `/invoices?post=true|false` | Create draft, or create and post |
| PUT | `/invoices/{id}?post=true|false` | **Drafts only** |
| POST | `/invoices/{id}/post` | Draft → posted |
| DELETE | `/invoices/{id}` | Drafts only; a linked quotation goes back to `ACCEPTED` |
| POST | `/invoices/{id}/cancel` | `{ "reason": "..." }` (min 3 chars) |
| GET | `/customers/{id}/open-invoices` | Posted, unpaid, oldest first: `{ id, number, date, dueDate, total, paid, balance, daysOverdue }` |

Read model adds: `paymentStatus`, `balance` (= total − paid, posted only), and for `accounts:viewMargin` users only: `cost`, `margin` and per-line `unitCost`.

Validation: customer active; job open; `dueDate >= date`; at least one line; qty > 0; rate ≥ 0; total > 0 to post.

**Posting (sales invoice)**, number from SALES_INVOICE series:
```
Dr  Receivables (customer, job)           total
Cr  Sales            (stock lines)        line amount   (job)
Cr  Service income   (service lines)      line amount   (job)
Dr  Cost of goods sold (job)              Σ qty × avg_cost of stock lines
Cr  Inventory                             same
```
Stock: `stock_out` per stock line; save the returned cost as the line's `unit_cost`.

**Cancel**: only POSTED; refuse if `paid > 0` (`409 HAS_PAYMENTS`: `This invoice has payments or credit notes against it. Cancel those first.`) or if a posted credit note links to it. Reverse entries; stock_in each stock line at its `unit_cost`; status `CANCELLED`; the number is kept.

**Profit margin must never appear on customer documents.** The print/PDF endpoints build their payload from a separate DTO with no cost fields (section 11).

### 6.6 Delivery notes (BR-SAL-06)
| Method | Path | Notes |
|---|---|---|
| GET | `/delivery-notes?invoiceId=&customerId=` | |
| GET | `/delivery-notes/{id}` | |
| GET | `/invoices/{id}/delivery-remaining` | Stock lines grouped per item: `{ itemId, itemCode, nameEn, nameAr, uom, invoiced, delivered }` |
| POST | `/delivery-notes` | `{ invoiceId, date, deliveryAddress?, notes?, lines: [{ itemId, qty }] }` |

- Only from POSTED invoices. Per item, `qty <= invoiced − already delivered` (`409 OVER_DELIVERY`).
- **No ledger posting and no stock movement**: stock left on the invoice (decision D5).
- Lines carry code, both names, unit and quantity only. No prices anywhere in the response.

### 6.7 Credit notes / sales returns (BR-SAL-07)
| Method | Path | Notes |
|---|---|---|
| GET | `/credit-notes?customerId=&invoiceId=` | |
| GET | `/credit-notes/{id}` | |
| POST | `/credit-notes` | Posts immediately (SALES_RETURN series) |
| POST | `/credit-notes/{id}/cancel` | `{ reason }` |

```json
{ "customerId": "...", "date": "...", "invoiceId": "optional", "restock": true,
  "jobId": null, "reference": "...", "notes": "...", "lines": [ { "itemId": "...", "qty": "2", "rate": "27.000" } ] }
```
- With `invoiceId`: same customer, invoice POSTED, every item must be on it, and `qty + earlier returns <= invoiced qty` (`409 OVER_RETURN`). Job defaults to the invoice's.
- **Posting**:
```
Dr  Sales returns (job)                   total
Cr  Receivables (customer, job)           total
-- if restock, for stock lines:
Dr  Inventory                             Σ qty × unit_cost
Cr  Cost of goods sold (job)              same
```
`unit_cost` = the linked invoice line's `unit_cost` for that item, else the current `avg_cost`; stock_in at that cost.
- **Allocation**: if linked, allocate `min(total, invoice balance)` to the invoice (`acc_allocations`, payment_type CREDIT_NOTE). The remainder is customer credit on account.
- Cancel: reverse entries; if restocked, `stock_out_at_cost` per line; remove allocations.

### 6.8 Customer receipts (BR-SAL-08, BR-ACC-05)
| Method | Path | Notes |
|---|---|---|
| GET | `/receipts?customerId=&from=&to=` | |
| GET | `/receipts/{id}` | |
| POST | `/receipts` | Posts immediately |
| POST | `/receipts/{id}/cancel` | `{ reason }` (e.g. bounced cheque) |

```json
{ "customerId": "...", "date": "...", "method": "BANK", "accountId": "<bank ledger account>",
  "amount": "185.000", "reference": "CHQ 004512", "notes": "",
  "allocations": [ { "documentId": "<invoice id>", "amount": "185.000" } ] }
```
- `method: CASH` → `accountId` must be an `is_cash` account, series CASH_RECEIPT. `BANK` → `is_bank`, series BANK_RECEIPT.
- `Σ allocations <= amount`; each allocation ≤ that invoice's balance; invoices must be the customer's and POSTED.
- **Posting**: Dr Cash/Bank `amount` / Cr Receivables (customer) `amount`. Unallocated money stays on account.
- Response: `{ id, number, ..., allocations: [{ documentId, documentNumber, amount }], status }`.
- Cancel: refuse if the bank line is reconciled (`409 RECONCILED`); reverse; remove allocations.

---

## 7. Purchases (frontend next milestone)

Mirror of Sales with vendors and payables.

| Resource | Endpoints | Series |
|---|---|---|
| Vendors | as customers, `/vendors` | |
| Purchase bills | `GET/POST /bills`, `GET/PUT /bills/{id}` (draft), `POST /bills/{id}/post`, `DELETE` draft, `POST /bills/{id}/cancel`, `GET /vendors/{id}/open-bills` | PURCHASE_BILL |
| Purchase returns / vendor credits | `GET/POST /purchase-returns`, `POST /purchase-returns/{id}/cancel` | PURCHASE_RETURN |
| Vendor payments | `GET/POST /vendor-payments`, `POST /vendor-payments/{id}/cancel` | CASH_PAYMENT or BANK_PAYMENT |

Bill body: `{ vendorId, vendorRef, date, dueDate, jobId?, reference?, notes?, lines: [{ itemId, qty, rate }] }`. Also allow **expense lines** without an item: `{ accountId, description, amount }` for non-stock costs and direct job expenses.

**Bill posting**
```
Dr  Inventory            stock lines      (stock_in at rate → updates avg cost)
Dr  Direct job expenses  service lines    (job)
Dr  <expense account>    expense lines    (job)
Cr  Payables (vendor, job)                total
```
**Purchase return**: Dr Payables (vendor) / Cr Inventory at the bill line rate (`stock_out_at_cost`); allocate to the linked bill; remainder is vendor credit.
**Vendor payment**: Dr Payables (vendor) / Cr Cash or Bank; allocations to bills mark them Paid / Partially paid.
**Cancel bill**: refuse if paid; `stock_out_at_cost` per stock line (refuse if that would go negative and negative stock is off); reverse.

---

## 8. Banking, journals, contras, stock adjustments

### 8.1 Bank accounts (BR-BNK-01)
Bank accounts are ledger accounts with `is_bank = true` plus `bank_name`, `bank_account_number`, `iban` (created through `/chart`).
`GET /bank-accounts` → `[{ account, bookBalance, unreconciled }]`.

### 8.2 Bank receipts / payments (BR-BNK-03)
Customer and vendor money uses `/receipts` and `/vendor-payments` with `method: BANK`. For other bank movements (bank charges, interest, owner capital): `POST /bank-transactions` `{ type: RECEIPT|PAYMENT, bankAccountId, date, counterAccountId, amount, reference, narration, jobId? }`, numbered BANK_RECEIPT or BANK_PAYMENT. Cash equivalents use CASH_RECEIPT / CASH_PAYMENT.

### 8.3 Bank reconciliation (BR-BNK-02)
| Method | Path | Notes |
|---|---|---|
| GET | `/bank-accounts/{id}/reconciliation?statementDate=` | Uncleared and cleared bank lines up to the date |
| POST | `/bank-accounts/{id}/reconciliation` | `{ statementDate, statementBalance, clearedLineIds: [], unclearedLineIds: [] }` sets or unsets `cleared_on` |

Response shows `bookBalance`, `clearedBalance`, `statementBalance`, `difference = statementBalance − clearedBalance`, uncleared receipts and payments. Cleared lines cannot be reversed until un-cleared.

### 8.4 Journal vouchers (BR-ACC-03)
`GET/POST /journals`, `GET /journals/{id}`, `POST /journals/{id}/cancel`. Body `{ date, narration, lines: [{ accountId, debit, credit, customerId?, vendorId?, jobId?, memo? }] }`. Must balance. Lines on Receivables or Payables require the customer or vendor. Series JOURNAL.

### 8.5 Contra vouchers
`POST /contras` `{ date, fromAccountId, toAccountId, amount, reference, narration }`. Both accounts must be cash or bank and different. Dr to / Cr from. Series CONTRA.

### 8.6 Stock adjustments (BR-INV-02)
`POST /stock-adjustments` `{ date, reason, lines: [{ itemId, qtyChange }] }` (signed). Increase: stock_in at current avg cost, Dr Inventory / Cr Stock Adjustments. Decrease: stock_out, Dr Stock Adjustments / Cr Inventory. Series STOCK_ADJUSTMENT. Requires `accounts:setup` or a dedicated `accounts:adjustStock` permission.

---

## 9. Ledger and setup endpoints (frontend built)

### 9.1 Chart of accounts (BR-ACC-01, 02)
| Method | Path | Notes |
|---|---|---|
| GET | `/chart` | Flat list; the frontend builds the tree |
| GET | `/chart/balances?asOf=` | `{ "<accountId>": "<debit minus credit>" }` |
| POST | `/chart` | `{ code, name, type, parentId?, isGroup, isBank?, bankDetails?: { bankName, accountNumber, iban } }` |
| PUT | `/chart/{id}` | Same plus `status` |
| DELETE | `/chart/{id}` | |

Rules: code unique; the parent must be a group of the same type; no cycles; system accounts keep their type, cannot be deactivated or deleted; an account with postings or sub-accounts cannot switch between group and ledger, and cannot be deleted (deactivate instead).

### 9.2 Journal register and trial balance
- `GET /ledger/entries?from=&to=&docType=&search=` → entries with lines, newest first.
- `GET /ledger/trial-balance?from=&to=` → `{ rows: [{ account, debit, credit }], totalDebit, totalCredit }`.
  - Balance sheet accounts: cumulative to `to`.
  - Income and expense: only `from` to `to`; earlier P&L is folded into Retained Earnings so totals still balance.
  - Rows with zero balance omitted; groups omitted.
- `GET /ledger/account?accountId=|customerId=|vendorId=&from=&to=` → `{ opening, rows: [{ date, number, docType, sourceId, narration, debit, credit, balance }], closing }`. With `customerId` it is the customer statement (Receivables lines for that customer).

### 9.3 Item ledger (BR-INV-03)
`GET /items/{id}/ledger` → movements sorted by date then creation, each `{ date, docType, sourceId, number, qty, unitCost, balanceQty, partyName }`, where `balanceQty` is the running balance in that order.

### 9.4 Number series and settings
- `GET /series`; `PUT /series/{docType}` `{ prefix, nextNumber, padding }`. Prefix unique across series; `nextNumber` cannot go below the current value with the same prefix; padding 1 to 10.
- `GET /settings`; `PATCH /settings` `{ allowNegativeStock?, ageingBuckets?, lockDate?, fiscalYearStartMonth? }`. Buckets must be increasing positive integers.

---

## 10. Reports (BR-REP, frontend next milestone)

Every report: `GET /reports/{name}?...&format=json|pdf|xlsx`. JSON for the screen; `pdf` and `xlsx` stream a file (`Content-Disposition: attachment`). **Same query, same numbers.** English labels, KWD to 3 decimals; Arabic item names only where items are listed.

| name | Params | Content |
|---|---|---|
| `trial-balance` | from, to | 9.2 |
| `profit-and-loss` | from, to | Trading section (Sales − Sales returns; opening stock + purchases − closing stock, or COGS from `is_trading` accounts), Gross profit, other income, expenses by group, Net profit |
| `balance-sheet` | asOf | Assets, Liabilities, Equity by group, current-period profit in Equity; must balance |
| `ageing` | type=receivable\|payable, asOf | Per party: buckets from `ageing_buckets` by days past due, total |
| `outstanding` | type, asOf | Open invoices or bills with days overdue |
| `debtors` / `creditors` | asOf, mode=summary\|ledger | Balances per party; ledger mode includes rows |
| `sales-analysis` / `purchase-analysis` | from, to, groupBy=document\|item\|party | Qty, amount; sales adds cost and margin for `viewMargin` users only |
| `stock` | asOf | Item, qty, avg cost, value; totals |
| `job-costing` | jobId?, from?, to? | Per job: quoted revenue, estimated cost, actual revenue, actual cost, net profit, variance (BR-REP-06) |
| `day-book` | from, to | All entries |

**Job costing rule (decision D6)**
- Quoted revenue = Σ quotation totals for the job (status ≠ REJECTED); estimated cost = Σ qty × `est_unit_cost`.
- Actual revenue = Σ posted invoice totals − Σ posted credit note totals for the job.
- Actual cost = COGS lines tagged to the job (net of restocked returns) + Direct job expenses and expense lines tagged to the job (bills, journals, bank payments).
- Stock bought on a bill counts only when sold, to avoid counting it twice.
- Variance = actual − quoted, for revenue, cost and profit.

---

## 11. Printing (BR-REP-07)

`GET /print/{docType}/{id}?format=pdf` for `quotation`, `invoice`, `delivery-note`, `credit-note`, `receipt`, `vendor-payment`, `bill`, `journal`, `contra`, `stock-adjustment`.

- Render HTML templates with headless Chromium (Playwright or Puppeteer) to A4 PDF. Embed an Arabic font (Noto Naskh Arabic) and the company logo. wkhtmltopdf does not shape Arabic correctly; do not use it.
- Only the Arabic item name cell is `dir="rtl"`; everything else is English, left to right (BRD 4).
- Customer documents are built from a **print DTO without cost fields** (no `unitCost`, `estUnitCost`, `cost`, `margin`). Delivery notes have no prices or totals at all.
- Cancelled documents print with a CANCELLED watermark.
- Templates are finalised when Qlink sends their formats (BRD 5.1). The frontend's browser layout (`src/features/accounts/print/PrintDocumentPage.tsx`) shows the required fields and can be the starting HTML.

---

## 12. Legacy migration (BR-MIG, frontend next milestone)

| Method | Path | Notes |
|---|---|---|
| GET | `/import/templates/{entity}` | Download the `.xlsx` template |
| POST | `/import/{entity}` (multipart) | Upload → batch in `VALIDATED` or `FAILED` state |
| GET | `/import/batches/{id}` | Row counts and per-row errors (`{ row, column, message }`) |
| POST | `/import/batches/{id}/commit` | All-or-nothing in one transaction |

Entities, in order: `chart`, `customers`, `vendors`, `items` (with `name_ar`, opening qty and rate), `opening-balances` (account, debit, credit; must balance), `open-invoices`, `open-bills` (imported as POSTED documents with their original numbers and balances so they can be paid), `history` (read-only past transactions).

All opening data is dated at the **cut-over date** and posted against Opening Balance Equity. Before go-live, Qlink signs off that the migrated Trial Balance and stock totals equal the old system's (BR-MIG-02). Imported original numbers must not collide with live series: start live series after the highest imported number.

---

## 13. Decisions assumed (change before build if needed)

| # | Decision | Assumed |
|---|---|---|
| D1 | Books kept per | Company (the legal entity). Sub-companies are not used in Accounts. |
| D2 | Editing posted documents | Not allowed. Cancel (reversal entry, number kept) and recreate. Drafts are freely editable. |
| D3 | Period lock | Yes, `lock_date` in settings. |
| D4 | Negative stock | Blocked by default; a setting allows it. |
| D5 | When stock leaves | On the sales invoice. Delivery notes do not move stock. |
| D6 | Job costing | Section 10 rule. |
| D7 | Margin visibility | `accounts:viewMargin` (Admin today). |
| D8 | Number series | Contra series added; numbers do not restart per financial year. |
| D9 | Tax | None (no VAT in Kuwait). No tax fields. |
| D10 | Financial year | Starts January (setting). |
| D11 | Credit/receipt left over | Stays on the party's account; a later "apply credit" endpoint can allocate it to new invoices. |

---

## 14. Acceptance checks for the backend

The mock passes these; the API must too (they can become integration tests):

1. Fresh company: trial balance balances after opening balances.
2. Quotation 10 × 27.000 + 1 service 50.000 = 320.000; convert gives an unnumbered draft; posting numbers it `INV-00001`.
3. Posting an invoice lowers stock and records cost at average cost; margin = total − cost.
4. Selling more than in stock fails and leaves stock, numbers and entries unchanged.
5. A 200.000 receipt against a 320.000 invoice makes it Partially paid; allocating more than the balance fails.
6. Delivering more than invoiced fails.
7. A restocking credit note for 2 units raises stock by 2 at the invoice's cost and reduces the invoice balance.
8. An invoice with payments cannot be cancelled; after cancelling the receipt and the credit note it can, and stock, customer balance and trial balance all return to their starting values.
9. A company without the Accounts module gets `403 FEATURE_DISABLED` on every endpoint.
10. Another company's ids return 404.
