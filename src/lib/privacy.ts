import type { UserRole } from "./auth";

/**
 * Single Source of Truth for strict server-side PII & financial sanitization.
 * Uses an explicit ALLOWLIST — never rely on UI hiding alone!
 *
 * - Worker PII/salary: allowed ONLY for MANAGER, SITE_SUPERVISOR (100% access), and ADMIN_HR.
 * - Machine financials (rates, deductions, bank/IBAN): allowed ONLY for MANAGER and SITE_SUPERVISOR (100% access).
 */
export function sanitizeWorkerForRole<T extends Record<string, unknown>>(
  worker: T,
  role: UserRole
): T {
  const canViewWorkerPii =
    role === "MANAGER" || role === "SITE_SUPERVISOR" || role === "ADMIN_HR";
  if (!canViewWorkerPii) {
    return {
      ...worker,
      phone: "",
      nationalId: "",
      birthDate: "",
      bankName: "",
      iban: "",
      baseSalary24Days: null,
    };
  }
  return worker;
}

export function sanitizeMachineForRole<T extends Record<string, unknown>>(
  machine: T,
  role: UserRole
): T {
  const canViewMachineFinancials = role === "MANAGER" || role === "SITE_SUPERVISOR";
  if (!canViewMachineFinancials) {
    return {
      ...machine,
      unitRate: 0,
      deduction: 0,
      bankName: "",
      iban: "",
    };
  }
  return machine;
}
