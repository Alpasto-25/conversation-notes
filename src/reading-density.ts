import { useCallback, useState } from "react";

export type ReadingDensity = "clean" | "focus" | "full";

export const READING_DENSITY_KEY = "conversation-notes-reading-density-v1";

export const READING_DENSITY_LABELS: Record<ReadingDensity, string> = {
  clean: "纯净",
  focus: "重点",
  full: "完整",
};

export function parseReadingDensity(raw: string | null | undefined): ReadingDensity {
  if (raw === "clean" || raw === "focus" || raw === "full") return raw;
  return "focus";
}

export function meaningfulSubtext(subtext?: string | null): string | undefined {
  if (!subtext) return undefined;
  const trimmed = subtext.trim();
  if (!trimmed || /^无(明显)?潜台词[。.！!]*$/.test(trimmed)) return undefined;
  return trimmed;
}

export function filterConfidentItems<T extends { probability: number }>(
  items: readonly T[],
  minProbability = 0.12,
): T[] {
  return items.filter((item, index) => index === 0 || item.probability >= minProbability);
}

export function useReadingDensity() {
  const [density, setDensityState] = useState<ReadingDensity>(() => {
    try {
      return parseReadingDensity(window.localStorage.getItem(READING_DENSITY_KEY));
    } catch {
      return "focus";
    }
  });

  const setDensity = useCallback((next: ReadingDensity) => {
    setDensityState(next);
    try {
      window.localStorage.setItem(READING_DENSITY_KEY, next);
    } catch {
      /* Session state still works when localStorage is unavailable. */
    }
  }, []);

  return { density, setDensity };
}
