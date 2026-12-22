import { ArrowRight } from "lucide-react";

/**
 * Appel à l'action de fin de section : le bouton de démo, seul, pour qu'il y
 * en ait toujours un à portée au fil de la page (l'en-tête n'est pas le seul à
 * en porter). Le bouton est un lien vers `#demo` : il ouvre la fenêtre de
 * demande, ou mène au formulaire du bas de page sans JavaScript.
 */
export function SectionCta({
  label = "Demander ma démo gratuite",
  grid = false,
}: {
  label?: string;
  /** Posé dans une grille à deux colonnes : il en prend toute la largeur, l'écart de la grille fait la marge */
  grid?: boolean;
}) {
  return (
    <div data-reveal data-section-cta className={`flex justify-center ${grid ? "lg:col-span-2" : "mt-12"}`}>
      <a
        href="#demo"
        className="cta focus-ring inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-primary-600 px-7 py-3.5 text-base font-semibold text-white shadow-md shadow-black/15 transition-[background-color,scale] hover:bg-primary-700 active:scale-[0.98]"
      >
        {label}
        <ArrowRight size={18} aria-hidden />
      </a>
    </div>
  );
}
