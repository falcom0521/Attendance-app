import { useMutation, useQuery } from '@tanstack/react-query';
import {
  accountsSettingsService,
  chartService,
  creditNoteService,
  customerService,
  deliveryNoteService,
  invoiceService,
  itemService,
  jobService,
  ledgerService,
  quotationService,
  receiptService,
  seriesService,
  type AccountInput,
  type ItemInput,
  type PartyInput,
} from '@/services/mock/accounts';
import type {
  CreditNoteInput,
  DeliveryNoteInput,
  ItemKind,
  Job,
  NumberSeries,
  QuotationStatus,
  ReceiptInput,
  SalesDocInput,
} from '@/types/accounts';
import type { AccountsSettings } from '@/types/accounts';

/**
 * Query hooks for the Accounts package. Every successful mutation refreshes all queries
 * (lib/queryClient.ts), so balances, statuses and stock stay in step across screens.
 */
export const accKeys = {
  all: ['accounts'] as const,
  chart: () => [...accKeys.all, 'chart'] as const,
  balances: (asOf?: string) => [...accKeys.all, 'balances', asOf] as const,
  customers: (p?: object) => [...accKeys.all, 'customers', p] as const,
  customer: (id: string) => [...accKeys.all, 'customer', id] as const,
  items: (p?: object) => [...accKeys.all, 'items', p] as const,
  jobs: () => [...accKeys.all, 'jobs'] as const,
  series: () => [...accKeys.all, 'series'] as const,
  settings: () => [...accKeys.all, 'settings'] as const,
  quotations: (p?: object) => [...accKeys.all, 'quotations', p] as const,
  quotation: (id: string) => [...accKeys.all, 'quotation', id] as const,
  invoices: (p?: object) => [...accKeys.all, 'invoices', p] as const,
  invoice: (id: string) => [...accKeys.all, 'invoice', id] as const,
  openInvoices: (customerId: string) => [...accKeys.all, 'openInvoices', customerId] as const,
  deliveryNotes: (p?: object) => [...accKeys.all, 'deliveryNotes', p] as const,
  deliveryNote: (id: string) => [...accKeys.all, 'deliveryNote', id] as const,
  remaining: (invoiceId: string) => [...accKeys.all, 'remaining', invoiceId] as const,
  creditNotes: (p?: object) => [...accKeys.all, 'creditNotes', p] as const,
  creditNote: (id: string) => [...accKeys.all, 'creditNote', id] as const,
  receipts: (p?: object) => [...accKeys.all, 'receipts', p] as const,
  receipt: (id: string) => [...accKeys.all, 'receipt', id] as const,
  entries: (p?: object) => [...accKeys.all, 'entries', p] as const,
  trialBalance: (p: object) => [...accKeys.all, 'trialBalance', p] as const,
  ledger: (p: object) => [...accKeys.all, 'ledger', p] as const,
  itemLedger: (id: string) => [...accKeys.all, 'itemLedger', id] as const,
};

// Accounting data changes with every posting, so always show fresh numbers.
const fresh = { staleTime: 0 };

// ── Setup ────────────────────────────────────────────────────────────────────
export const useChart = () => useQuery({ queryKey: accKeys.chart(), queryFn: () => chartService.list(), ...fresh });
export const useAccountBalances = (asOf?: string) =>
  useQuery({ queryKey: accKeys.balances(asOf), queryFn: () => chartService.balances(asOf), ...fresh });
export const useSaveAccount = () =>
  useMutation({ mutationFn: ({ id, input }: { id?: string; input: AccountInput }) => (id ? chartService.update(id, input) : chartService.create(input)) });
export const useDeleteAccount = () => useMutation({ mutationFn: (id: string) => chartService.remove(id) });

export const useCustomers = (p?: { search?: string; status?: string }) =>
  useQuery({ queryKey: accKeys.customers(p), queryFn: () => customerService.list(p), ...fresh });
export const useCustomer = (id: string) =>
  useQuery({ queryKey: accKeys.customer(id), queryFn: () => customerService.get(id), enabled: !!id, ...fresh });
export const useSaveCustomer = () =>
  useMutation({ mutationFn: ({ id, input }: { id?: string; input: PartyInput }) => (id ? customerService.update(id, input) : customerService.create(input)) });

export const useItems = (p?: { search?: string; kind?: ItemKind; status?: string }) =>
  useQuery({ queryKey: accKeys.items(p), queryFn: () => itemService.list(p), ...fresh });
export const useSaveItem = () =>
  useMutation({ mutationFn: ({ id, input }: { id?: string; input: ItemInput }) => (id ? itemService.update(id, input) : itemService.create(input)) });

export const useJobs = () => useQuery({ queryKey: accKeys.jobs(), queryFn: () => jobService.list(), ...fresh });
export const useSaveJob = () =>
  useMutation({ mutationFn: (input: { id?: string; code: string; name: string; customerId?: string; status: Job['status'] }) => jobService.save(input) });

export const useSeries = () => useQuery({ queryKey: accKeys.series(), queryFn: () => seriesService.list(), ...fresh });
export const useUpdateSeries = () =>
  useMutation({
    mutationFn: ({ docType, input }: { docType: NumberSeries['docType']; input: { prefix: string; nextNumber: number; padding: number } }) =>
      seriesService.update(docType, input),
  });

export const useAccountsSettings = () => useQuery({ queryKey: accKeys.settings(), queryFn: () => accountsSettingsService.get(), ...fresh });
export const useUpdateAccountsSettings = () => useMutation({ mutationFn: (patch: Partial<AccountsSettings>) => accountsSettingsService.update(patch) });

// ── Sales ────────────────────────────────────────────────────────────────────
export const useQuotations = (p?: { customerId?: string; status?: QuotationStatus; search?: string }) =>
  useQuery({ queryKey: accKeys.quotations(p), queryFn: () => quotationService.list(p), ...fresh });
export const useQuotation = (id: string) =>
  useQuery({ queryKey: accKeys.quotation(id), queryFn: () => quotationService.get(id), enabled: !!id, ...fresh });
export const useSaveQuotation = () =>
  useMutation({ mutationFn: ({ id, input }: { id?: string; input: SalesDocInput }) => (id ? quotationService.update(id, input) : quotationService.create(input)) });
export const useSetQuotationStatus = () =>
  useMutation({ mutationFn: ({ id, status }: { id: string; status: Exclude<QuotationStatus, 'CONVERTED'> }) => quotationService.setStatus(id, status) });
export const useConvertQuotation = () => useMutation({ mutationFn: (id: string) => quotationService.convertToInvoice(id) });

export const useInvoices = (p?: { customerId?: string; status?: string; jobId?: string; search?: string; from?: string; to?: string }) =>
  useQuery({ queryKey: accKeys.invoices(p), queryFn: () => invoiceService.list(p), ...fresh });
export const useInvoice = (id: string) =>
  useQuery({ queryKey: accKeys.invoice(id), queryFn: () => invoiceService.get(id), enabled: !!id, ...fresh });
export const useSaveInvoice = () =>
  useMutation({
    mutationFn: ({ id, input, post }: { id?: string; input: SalesDocInput; post: boolean }) =>
      id ? invoiceService.update(id, input, { post }) : invoiceService.create(input, { post }),
  });
export const usePostInvoice = () => useMutation({ mutationFn: (id: string) => invoiceService.post(id) });
export const useDeleteDraftInvoice = () => useMutation({ mutationFn: (id: string) => invoiceService.deleteDraft(id) });
export const useCancelInvoice = () => useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => invoiceService.cancel(id, reason) });
export const useOpenInvoices = (customerId: string) =>
  useQuery({ queryKey: accKeys.openInvoices(customerId), queryFn: () => invoiceService.openForCustomer(customerId), enabled: !!customerId, ...fresh });

export const useDeliveryNotes = (p?: { invoiceId?: string; customerId?: string }) =>
  useQuery({ queryKey: accKeys.deliveryNotes(p), queryFn: () => deliveryNoteService.list(p), ...fresh });
export const useDeliveryNote = (id: string) =>
  useQuery({ queryKey: accKeys.deliveryNote(id), queryFn: () => deliveryNoteService.get(id), enabled: !!id, ...fresh });
export const useRemainingToDeliver = (invoiceId: string) =>
  useQuery({ queryKey: accKeys.remaining(invoiceId), queryFn: () => deliveryNoteService.remaining(invoiceId), enabled: !!invoiceId, ...fresh });
export const useCreateDeliveryNote = () => useMutation({ mutationFn: (input: DeliveryNoteInput) => deliveryNoteService.create(input) });

export const useCreditNotes = (p?: { customerId?: string; invoiceId?: string }) =>
  useQuery({ queryKey: accKeys.creditNotes(p), queryFn: () => creditNoteService.list(p), ...fresh });
export const useCreditNote = (id: string) =>
  useQuery({ queryKey: accKeys.creditNote(id), queryFn: () => creditNoteService.get(id), enabled: !!id, ...fresh });
export const useCreateCreditNote = () => useMutation({ mutationFn: (input: CreditNoteInput) => creditNoteService.create(input) });
export const useCancelCreditNote = () => useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => creditNoteService.cancel(id, reason) });

export const useReceipts = (p?: { customerId?: string; from?: string; to?: string }) =>
  useQuery({ queryKey: accKeys.receipts(p), queryFn: () => receiptService.list(p), ...fresh });
export const useReceipt = (id: string) =>
  useQuery({ queryKey: accKeys.receipt(id), queryFn: () => receiptService.get(id), enabled: !!id, ...fresh });
export const useCreateReceipt = () => useMutation({ mutationFn: (input: ReceiptInput) => receiptService.create(input) });
export const useCancelReceipt = () => useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => receiptService.cancel(id, reason) });

// ── Ledger ───────────────────────────────────────────────────────────────────
export const useJournalEntries = (p?: { from?: string; to?: string; docType?: string; search?: string }) =>
  useQuery({ queryKey: accKeys.entries(p), queryFn: () => ledgerService.entries(p), ...fresh });
export const useTrialBalance = (p: { from?: string; to: string }) =>
  useQuery({ queryKey: accKeys.trialBalance(p), queryFn: () => ledgerService.trialBalance(p), ...fresh });
export const useAccountLedger = (p: { accountId?: string; customerId?: string; vendorId?: string; from?: string; to?: string }, enabled = true) =>
  useQuery({ queryKey: accKeys.ledger(p), queryFn: () => ledgerService.accountLedger(p), enabled, ...fresh });
export const useItemLedger = (itemId: string) =>
  useQuery({ queryKey: accKeys.itemLedger(itemId), queryFn: () => ledgerService.itemLedger(itemId), enabled: !!itemId, ...fresh });
