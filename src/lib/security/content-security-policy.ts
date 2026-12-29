const FONT_CDN = "https://1.www.s81c.com";

function supabaseOrigins(supabaseUrl: string | undefined): { https?: string; websocket?: string } {
  if (!supabaseUrl) return {};
  try {
    const url = new URL(supabaseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return {};
    if (url.username || url.password) return {};
    return {
      https: url.origin,
      websocket: `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`,
    };
  } catch {
    return {};
  }
}

export function buildContentSecurityPolicy(nonce: string, options: { development?: boolean; supabaseUrl?: string } = {}): string {
  if (!/^[A-Za-z0-9+/_=-]{16,128}$/.test(nonce)) throw new Error("CSP nonce must be a random base64-compatible value.");
  const origins = supabaseOrigins(options.supabaseUrl);
  const connectSources = ["'self'", origins.https, origins.websocket];
  if (options.development) connectSources.push("ws://localhost:3000", "ws://127.0.0.1:3000");

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${options.development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' data: blob:${origins.https ? ` ${origins.https}` : ""}`,
    `font-src 'self' data: ${FONT_CDN}`,
    `connect-src ${connectSources.filter((source): source is string => Boolean(source)).join(" ")}`,
    "frame-src 'self' blob:",
    "frame-ancestors 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(options.development ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}
