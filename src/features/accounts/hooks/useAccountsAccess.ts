import { useAuthStore } from '@/store/authStore';
import { hasPermission } from '@/config/permissions';
import { useCustomers, useJobs } from './useAccounts';

export function useAccountsAccess() {
  const { user } = useAuthStore();
  return {
    canManage: !!user && hasPermission(user.role, 'accounts:manage'),
    canSeeMargin: !!user && hasPermission(user.role, 'accounts:viewMargin'),
    canSetup: !!user && hasPermission(user.role, 'accounts:setup'),
  };
}

/** id → name lookups for list screens. */
export function useLookups() {
  const { data: customers = [] } = useCustomers();
  const { data: jobs = [] } = useJobs();
  const customerName = (id?: string) => customers.find((c) => c.party.id === id)?.party.name ?? '';
  const jobCode = (id?: string) => jobs.find((j) => j.id === id)?.code ?? '';
  return { customers, jobs, customerName, jobCode };
}
