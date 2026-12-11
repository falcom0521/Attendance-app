import { Navigate } from 'react-router-dom';
import { useFeatureAccess } from '@/features/modules/hooks/useModules';
import { SalesDocFormPage } from './sales/SalesDocFormPage';
import { SalesDocViewPage } from './sales/SalesDocViewPage';
import { ACC } from './components/shared';

/**
 * Route entry points for the Accounts package, loaded as one chunk. Wrappers pass the document
 * kind to the shared form and view pages.
 */
export { SalesPage } from './sales/SalesPage';
export { ReceiptFormPage, ReceiptViewPage } from './sales/ReceiptPages';
export { DeliveryNoteFormPage, DeliveryNoteViewPage } from './sales/DeliveryNotePages';
export { CustomerStatementPage } from './sales/CustomerStatementPage';
export { InventoryPage, ItemLedgerPage } from './inventory/InventoryPages';
export { AccountingPage } from './accounting/AccountingPage';
export { PrintDocumentPage } from './print/PrintDocumentPage';

export const InvoiceFormPage = () => <SalesDocFormPage kind="invoice" />;
export const InvoiceViewPage = () => <SalesDocViewPage kind="invoice" />;
export const QuotationFormPage = () => <SalesDocFormPage kind="quotation" />;
export const QuotationViewPage = () => <SalesDocViewPage kind="quotation" />;
export const CreditNoteFormPage = () => <SalesDocFormPage kind="credit-note" />;
export const CreditNoteViewPage = () => <SalesDocViewPage kind="credit-note" />;

/** /admin/accounts → the first Accounts area the company has switched on. */
export function AccountsIndex() {
  const access = useFeatureAccess();
  if (access.isLoading) return null;
  const first = (
    [
      ['accounts.sales', 'sales'],
      ['accounts.inventory', 'inventory'],
      ['accounts.accounting', 'accounting'],
    ] as const
  ).find(([f]) => access.isFeatureEnabled(f));
  return <Navigate to={first ? `${ACC}/${first[1]}` : '/admin/employees'} replace />;
}
