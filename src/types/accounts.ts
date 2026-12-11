import type { Fils, Qty } from '@/lib/money';

/**
 * Accounts package domain. Amounts are integer fils and quantities integer thousandths
 * (see lib/money.ts). Every record belongs to one company (the legal entity keeping the books).
 */

// ── Setup ────────────────────────────────────────────────────────────────────

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';

/** Accounts the posting engine needs. They exist in every chart and cannot be deleted. */
export type SystemAccount =
  | 'CASH'
  | 'RECEIVABLES'
  | 'INVENTORY'
  | 'PAYABLES'
  | 'OPENING_EQUITY'
  | 'RETAINED_EARNINGS'
  | 'SALES'
  | 'SALES_RETURNS'
  | 'SERVICE_INCOME'
  | 'COGS'
  | 'PURCHASES_EXPENSE'
  | 'STOCK_ADJUSTMENT';

export interface Account {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  /** Parent group; root groups have none. */
  parentId?: string;
  /** Groups only hold sub-accounts; postings go to non-group accounts. */
  isGroup: boolean;
  systemKey?: SystemAccount;
  /** Set on the ledger account behind each bank account. */
  isBank?: boolean;
  isCash?: boolean;
  bankDetails?: { bankName: string; accountNumber: string; iban?: string };
  /** Trading section of the P&L (sales, returns, cost of goods sold, purchases). */
  isTrading?: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

export type DocType =
  | 'QUOTATION'
  | 'SALES_INVOICE'
  | 'DELIVERY_NOTE'
  | 'SALES_RETURN'
  | 'PURCHASE_BILL'
  | 'PURCHASE_RETURN'
  | 'CASH_RECEIPT'
  | 'CASH_PAYMENT'
  | 'BANK_RECEIPT'
  | 'BANK_PAYMENT'
  | 'JOURNAL'
  | 'CONTRA'
  | 'STOCK_ADJUSTMENT'
  | 'OPENING';

export interface NumberSeries {
  docType: DocType;
  label: string;
  prefix: string;
  nextNumber: number;
  padding: number;
}

export interface AccountsSettings {
  /** Block stock items going below zero (default) or allow it. */
  allowNegativeStock: boolean;
  /** Days for ageing buckets, e.g. [30, 60, 90] → 0-30, 31-60, 61-90, 90+. */
  ageingBuckets: number[];
  /** Postings dated on or before this date are rejected. */
  lockDate?: string;
  fiscalYearStartMonth: number;
}

// ── Parties & masters ───────────────────────────────────────────────────────

export interface Party {
  id: string;
  code: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** Civil ID or commercial registration number. */
  registrationNo?: string;
  paymentTermsDays: number;
  /** Positive = they owe us (customer) / we owe them (vendor), as of the cut-over date. */
  openingBalance: Fils;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export type Customer = Party & { kind: 'CUSTOMER' };
export type Vendor = Party & { kind: 'VENDOR' };

export interface PartyWithBalance<P extends Party = Party> {
  party: P;
  balance: Fils;
}

export type ItemKind = 'STOCK' | 'SERVICE';

export interface Item {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: ItemKind;
  uom: string;
  purchasePrice: Fils;
  sellingPrice: Fils;
  openingQty: Qty;
  /** Cost per unit for the opening stock. */
  openingRate: Fils;
  /** Live stock and weighted average cost per unit (maintained by postings). */
  stockQty: Qty;
  avgCost: Fils;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface Job {
  id: string;
  code: string;
  name: string;
  customerId?: string;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
}

// ── Ledger ───────────────────────────────────────────────────────────────────

export interface JournalLine {
  accountId: string;
  debit: Fils;
  credit: Fils;
  customerId?: string;
  vendorId?: string;
  jobId?: string;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  docType: DocType;
  /** Id and number of the document that created this entry. */
  sourceId: string;
  number: string;
  narration: string;
  lines: JournalLine[];
  /** Reversal entries point at the entry they cancel. */
  reversalOf?: string;
  /** Cleared on a bank statement (bank lines only), keyed by account id. */
  clearedOn?: Record<string, string>;
  createdAt: string;
  createdBy: string;
}

export interface StockMovement {
  id: string;
  itemId: string;
  date: string;
  docType: DocType;
  sourceId: string;
  number: string;
  /** Positive in, negative out. */
  qty: Qty;
  /** Cost per unit of this movement. */
  unitCost: Fils;
  /** Running stock after the movement (in posting order). */
  balanceQty: Qty;
  partyName?: string;
  createdAt: string;
}

// ── Documents ────────────────────────────────────────────────────────────────

export type DocStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERDUE';
export type QuotationStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'CONVERTED';

/** A line on a quotation, invoice, credit note, bill or return. */
export interface DocLine {
  id: string;
  itemId: string;
  /** Snapshots taken when the line is saved, so later item edits don't change old documents. */
  itemCode: string;
  nameEn: string;
  nameAr: string;
  uom: string;
  qty: Qty;
  rate: Fils;
  amount: Fils;
  /** Cost per unit at posting (sales) or the cost used (returns). Internal only. */
  unitCost?: Fils;
  /** Quotations: estimated cost per unit, for job costing. Internal only. */
  estUnitCost?: Fils;
}

interface DocBase {
  id: string;
  number: string;
  date: string;
  jobId?: string;
  reference?: string;
  notes?: string;
  lines: DocLine[];
  total: Fils;
  createdAt: string;
  createdBy: string;
  postedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

export interface Quotation extends DocBase {
  customerId: string;
  validUntil: string;
  status: QuotationStatus;
  invoiceId?: string;
}

export interface SalesInvoice extends DocBase {
  customerId: string;
  dueDate: string;
  status: DocStatus;
  quotationId?: string;
  /** Payments and credit notes matched against this invoice. */
  paid: Fils;
}

export interface CreditNote extends DocBase {
  customerId: string;
  invoiceId?: string;
  /** Put returned stock items back into inventory. */
  restock: boolean;
  status: DocStatus;
  /** Amount matched to invoices (to the linked invoice first). The rest is customer credit. */
  allocated: Fils;
}

export interface DeliveryNote {
  id: string;
  number: string;
  date: string;
  invoiceId: string;
  customerId: string;
  deliveryAddress?: string;
  notes?: string;
  lines: Array<Pick<DocLine, 'id' | 'itemId' | 'itemCode' | 'nameEn' | 'nameAr' | 'uom' | 'qty'>>;
  createdAt: string;
  createdBy: string;
}

export interface PurchaseBill extends DocBase {
  vendorId: string;
  vendorRef?: string;
  dueDate: string;
  status: DocStatus;
  paid: Fils;
}

export interface PurchaseReturn extends DocBase {
  vendorId: string;
  billId?: string;
  status: DocStatus;
  allocated: Fils;
}

export type PayMethod = 'CASH' | 'BANK';

export interface Allocation {
  documentId: string;
  documentNumber: string;
  amount: Fils;
}

export interface Receipt {
  id: string;
  number: string;
  date: string;
  customerId: string;
  method: PayMethod;
  /** Ledger account the money went into (a cash or bank account). */
  accountId: string;
  amount: Fils;
  reference?: string;
  notes?: string;
  allocations: Allocation[];
  status: DocStatus;
  createdAt: string;
  createdBy: string;
  cancelledAt?: string;
}

export type VendorPayment = Omit<Receipt, 'customerId'> & { vendorId: string };

// ── Line inputs (what the forms send) ───────────────────────────────────────

export interface DocLineInput {
  itemId: string;
  qty: Qty;
  rate: Fils;
}

export interface SalesDocInput {
  customerId: string;
  date: string;
  /** Invoice due date / quotation valid-until. */
  dueDate: string;
  jobId?: string;
  reference?: string;
  notes?: string;
  lines: DocLineInput[];
}

export interface CreditNoteInput {
  customerId: string;
  date: string;
  invoiceId?: string;
  restock: boolean;
  jobId?: string;
  reference?: string;
  notes?: string;
  lines: DocLineInput[];
}

export interface ReceiptInput {
  customerId: string;
  date: string;
  method: PayMethod;
  accountId: string;
  amount: Fils;
  reference?: string;
  notes?: string;
  allocations: Array<{ documentId: string; amount: Fils }>;
}

export interface DeliveryNoteInput {
  invoiceId: string;
  date: string;
  deliveryAddress?: string;
  notes?: string;
  lines: Array<{ itemId: string; qty: Qty }>;
}

// ── Reports ──────────────────────────────────────────────────────────────────

export interface TrialBalanceRow {
  account: Account;
  debit: Fils;
  credit: Fils;
}

export interface LedgerRow {
  date: string;
  number: string;
  docType: DocType;
  sourceId: string;
  narration: string;
  debit: Fils;
  credit: Fils;
  balance: Fils;
}

export interface OpenDocument {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  total: Fils;
  paid: Fils;
  balance: Fils;
  daysOverdue: number;
}
