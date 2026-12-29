"use client";

import { useActionState } from "react";

/** Retain the form and show a recoverable error when the transport fails. */
export function useSafeActionState<State extends object>(
  action: (previous: Awaited<State>, payload: FormData) => State | Promise<State>,
  initial: Awaited<State>,
) {
  return useActionState(async (previous: Awaited<State>, payload: FormData): Promise<Awaited<State>> => {
    try { return await action(previous, payload); }
    catch (error) {
      // Preserve Next.js redirect/not-found control flow from server actions.
      if (error && typeof error === "object" && "digest" in error && typeof error.digest === "string"
        && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(error.digest)) throw error;
      const message = "The request could not be confirmed. Your entries are retained. Review the latest record before retrying.";
      return { ...initial, ok: false, message, error: message } as Awaited<State>;
    }
  }, initial);
}
