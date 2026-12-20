"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/**
 * Onglets des cabinets de la section Contact : un bouton par cabinet
 * (« Cabinet · Albi »), une fiche par onglet (adresse, itinéraire,
 * rendez-vous, carte). Les fiches sont rendues par le serveur et passées
 * telles quelles ; seule la fiche choisie est montée — une seule carte Google
 * chargée à la fois.
 */
export function CabinetTabs({ tabs }: { tabs: { label: string; panel: ReactNode }[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // Au clavier : flèches, Début et Fin passent d'un onglet à l'autre (schéma « tabs » d'ARIA)
  function onKeyDown(event: KeyboardEvent, index: number) {
    const last = tabs.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <div data-testid="cabinets">
      <div role="tablist" aria-label="Cabinets" className="flex flex-wrap justify-center gap-2">
        {tabs.map((tab, i) => {
          const selected = i === active;
          return (
            <button
              key={i}
              ref={(node) => {
                buttons.current[i] = node;
              }}
              type="button"
              role="tab"
              id={`${id}-onglet-${i}`}
              aria-selected={selected}
              aria-controls={`${id}-fiche`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(event) => onKeyDown(event, i)}
              className={`min-h-11 rounded-[var(--r-pill)] px-5 py-2.5 text-[0.95rem] font-medium transition-colors ${
                selected
                  ? "bg-[var(--site-primary)] text-white shadow-sm"
                  : "bg-[var(--site-surface)] text-[var(--site-primary-dark)] ring-1 ring-[var(--site-text)]/10 hover:bg-[var(--site-soft)]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-fiche`} aria-labelledby={`${id}-onglet-${active}`} className="mt-6">
        {tabs[active]?.panel}
      </div>
    </div>
  );
}
