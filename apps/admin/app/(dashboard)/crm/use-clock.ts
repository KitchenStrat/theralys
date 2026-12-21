"use client";

import { useEffect, useState } from "react";

/**
 * L'heure qu'il est, partie de celle du serveur puis rafraîchie chaque
 * minute : une tâche à heure dite passe au rouge quand son heure est passée,
 * sans recharger la page.
 */
export function useClock(initial: Date): Date {
  const stamp = initial.getTime();
  const [clock, setClock] = useState(initial);
  useEffect(() => {
    setClock(new Date(stamp));
    const timer = setInterval(() => setClock(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [stamp]);
  return clock;
}
