export function workspacePermissionSucceeded(data: unknown, error: unknown): boolean {
  return !error && data === true;
}
