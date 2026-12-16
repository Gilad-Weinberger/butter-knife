"use client";
import { createContext, useContext, type ReactNode } from "react";

/**
 * Guest mode: the public home page renders the app shell and calendar without a
 * session. Data hooks read this and stay idle, so nothing calls /api/v1 (and no
 * 401 bounces the visitor to /login).
 */
const GuestContext = createContext(false);

export function GuestProvider({ guest, children }: { guest: boolean; children: ReactNode }) {
  return <GuestContext.Provider value={guest}>{children}</GuestContext.Provider>;
}

export function useGuest(): boolean {
  return useContext(GuestContext);
}
