import type { RecordLifecycleAction } from "./actions";

export function lifecycleFailureMessage(
  action: RecordLifecycleAction,
  error: { code?: string; message: string } | null,
): string {
  const code = error?.code;
  const detail = error?.message ?? "";
  const normalized = detail.toLowerCase();
  if (code === "55000" && detail) return detail;
  if (code === "40001") return "The record state changed. Refresh the list and open the record again.";
  if (code === "P0002") return "This record is no longer available. Refresh the list before retrying.";
  if (code === "23503" || normalized.includes("depend") || normalized.includes("reference")) {
    return detail || "A protected linked record prevents this action. Review dependencies and refresh the record.";
  }
  if (action === "permanent_delete" && code === "42501") {
    if (normalized.includes("active super admin mfa is required")) {
      return "The database did not receive an AAL2 session for this request. Refresh the app and verify MFA again.";
    }
    if (normalized.includes("required super admin permission is missing")) {
      return "The Super Admin role is missing the permanent-delete permission. Ask the owner to review role permissions.";
    }
    if (normalized.includes("type delete and complete recent super admin mfa")) {
      return "The database rejected the DELETE confirmation or five-minute MFA check. Re-enter DELETE and verify a new authenticator code.";
    }
    return "The current session is not authorized for permanent deletion. Confirm Super Admin access and retry.";
  }
  if (action === "permanent_delete") {
    return "Permanent deletion was not approved. Refresh the record and review its current eligibility before retrying.";
  }
  return "This record could not be changed. Refresh it and review its current state.";
}
