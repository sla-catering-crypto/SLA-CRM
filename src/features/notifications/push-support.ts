export type PushAvailability = "ready" | "unsupported" | "permission-denied" | "key-missing";

export function pushAvailability(input: { supported: boolean; permission: NotificationPermission | "unsupported"; publicKey: string }): PushAvailability {
  if (!input.supported || input.permission === "unsupported") return "unsupported";
  if (input.permission === "denied") return "permission-denied";
  if (!input.publicKey) return "key-missing";
  return "ready";
}
