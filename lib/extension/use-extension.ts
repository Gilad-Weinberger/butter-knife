"use client";
import { useEffect, useState } from "react";
import { canUseExtension, detectExtension } from "./bridge";

export interface ExtensionState {
  /** null until the first check has answered. */
  installed: boolean | null;
  version: string | null;
  /** Desktop Chromium: the extension could be installed here. */
  supported: boolean;
}

/**
 * Whether the companion extension is installed. With `pollMs`, keeps checking until it is
 * (the install step waits for the student to add it), then stops.
 */
export function useExtension(pollMs?: number): ExtensionState {
  const [state, setState] = useState<ExtensionState>({ installed: null, version: null, supported: false });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const supported = canUseExtension();
    const check = async () => {
      const version = supported ? await detectExtension() : null;
      if (!alive) return;
      setState({ installed: version !== null, version, supported });
      if (version === null && supported && pollMs) timer = setTimeout(check, pollMs);
    };
    void check();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [pollMs]);
  return state;
}
