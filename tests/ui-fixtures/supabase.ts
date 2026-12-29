const result = async () => ({ data: null, error: { message: "Synthetic fixture: hosted requests are disabled" } });
export const createSupabaseBrowserClient = () => ({ storage: { from: () => ({ remove: result, upload: result }) }, auth: { mfa: { enroll: result, listFactors: async () => ({ data: { totp: [] }, error: null }), challenge: result, verify: result }, getSession: result } });
