"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api-client";

/** What this deployment supports, as reported by the backend (GET /config). */
export interface Features {
  pilot: boolean;
  phoneVerification: boolean;
  otp: boolean;
  uploads: boolean;
  realtime: boolean;
  documentsRequired: boolean;
}

// Until the backend answers, assume the full product, unless this build is marked as the pilot
// (NEXT_PUBLIC_PILOT_MODE=true avoids briefly showing pilot-disabled options).
const buildPilot = process.env.NEXT_PUBLIC_PILOT_MODE === "true";
const DEFAULT_FEATURES: Features = {
  pilot: buildPilot,
  phoneVerification: !buildPilot,
  otp: !buildPilot,
  uploads: !buildPilot,
  realtime: !buildPilot,
  documentsRequired: !buildPilot,
};

let current: Features = DEFAULT_FEATURES;
let loading: Promise<Features> | null = null;
const listeners = new Set<(f: Features) => void>();

/** Loads the feature flags once per page load (retried on the next call if it fails). */
export function loadFeatures(): Promise<Features> {
  if (!loading) {
    loading = fetch(`${API_BASE}/config`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`config ${res.status}`))))
      .then((body: { data?: { features?: Partial<Features> } }) => {
        current = { ...DEFAULT_FEATURES, ...(body.data?.features ?? {}) };
        listeners.forEach((fn) => fn(current));
        return current;
      })
      .catch(() => {
        loading = null;
        return current;
      });
  }
  return loading;
}

export function getFeatures(): Features {
  return current;
}

export function useFeatures(): Features {
  const [features, setFeatures] = useState<Features>(current);
  useEffect(() => {
    listeners.add(setFeatures);
    setFeatures(current);
    void loadFeatures();
    return () => { listeners.delete(setFeatures); };
  }, []);
  return features;
}
