import type { DocType } from '@/types/accounts';
import { ACC } from './shared';

/** Screen that shows the document behind a ledger line (undefined when there is none, e.g. opening balances). */
export function sourcePath(docType: DocType, sourceId: string): string | undefined {
  switch (docType) {
    case 'SALES_INVOICE':
      return `${ACC}/sales/invoices/${sourceId}`;
    case 'SALES_RETURN':
      return `${ACC}/sales/credit-notes/${sourceId}`;
    case 'CASH_RECEIPT':
    case 'BANK_RECEIPT':
      return sourceId.startsWith('rc-') ? `${ACC}/sales/receipts/${sourceId}` : undefined;
    default:
      return undefined;
  }
}
