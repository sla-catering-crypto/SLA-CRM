export type ActivityRequest = { label: string; request: string; error: { code?: string | null } | null };

export function dashboardActivityErrors(requests: ActivityRequest[]) {
  return requests.filter((item) => item.error).map((item) => ({
    label: item.label,
    request: item.request,
    code: /^[A-Z0-9_]{1,32}$/.test(item.error?.code ?? "") ? item.error!.code! : "UNKNOWN",
  }));
}
