"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Colonne de texte posée à côté d'une photo de section (« À propos »).
 *
 * Repliée, elle a la hauteur de la photo : l'en-tête (pastille, titre) et le
 * pied (boutons) restent visibles, le texte prend la place qui reste et se
 * fond vers le bas ; un bouton « Lire la suite » déroule le reste. Le calage
 * sur la photo est fait par la mise en page (`.hy-fold` dans `globals.css`),
 * pas par une mesure : il est juste dès le premier affichage, sans saut à
 * l'arrivée du script. Sur téléphone et tablette, où la photo est au-dessus
 * du texte, celui-ci se replie à une hauteur fixe.
 *
 * Le script ne fait que deux choses : dérouler et replier, et retirer le
 * bouton quand tout le texte tient déjà. Tout le texte est dans la page,
 * replié ou non (moteurs de recherche, lecteurs d'écran) ; sans script, il
 * s'affiche en entier.
 *
 * `likelyLong` : estimation faite par le serveur d'après la longueur du texte,
 * pour rendre le bouton dès le premier affichage quand il sera sans doute là.
 */
export function FoldedText({
  header,
  children,
  footer,
  likelyLong,
  className = "",
  bodyClassName = "",
}: {
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  likelyLong: boolean;
  className?: string;
  /** Classes de la zone repliable (son espacement avec l'en-tête) */
  bodyClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(likelyLong);
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  /** Hauteur du texte juste avant de dérouler ou de replier : point de départ du mouvement. */
  const heightBefore = useRef<number | null>(null);

  // Le texte dépasse-t-il de la place que lui laisse la photo ? Revu quand la fenêtre ou le texte change de taille
  useEffect(() => {
    const node = body.current;
    if (!node || open) return;
    const measure = () => {
      // Sur grand écran, le bouton prend sa place dans la colonne : sans lui, le texte aurait cette hauteur en plus
      const button = toggle.current;
      const sharesHeight = getComputedStyle(node).maxHeight === "none";
      const spare = button && sharesHeight ? button.offsetHeight + parseFloat(getComputedStyle(button).marginTop) : 0;
      setOverflows(node.scrollHeight > node.clientHeight + spare + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [open]);

  const flip = () => {
    heightBefore.current = body.current?.getBoundingClientRect().height ?? null;
    setOpen((value) => !value);
  };

  useLayoutEffect(() => {
    const node = body.current;
    const from = heightBefore.current;
    heightBefore.current = null;
    if (!node || from === null) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollTop = 0;
    if (open) {
      const to = node.getBoundingClientRect().height;
      if (!calm && to > from) {
        node.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: Math.min(620, 280 + (to - from) * 0.3), easing: "cubic-bezier(0.22, 0.8, 0.35, 1)" });
      }
      return;
    }
    // Replié depuis le bas d'un long texte : on revient au début de la section
    const section = node.closest("section");
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, [open]);

  /**
   * Le navigateur a fait défiler la zone repliée pour montrer quelque chose de
   * sa partie cachée — un lien atteint au clavier, un mot trouvé par la
   * recherche dans la page : on déroule, pour que ce soit visible.
   */
  const reveal = () => {
    const node = body.current;
    if (open || !node || node.scrollTop === 0) return;
    node.scrollTop = 0;
    heightBefore.current = node.getBoundingClientRect().height;
    setOpen(true);
  };

  return (
    <div data-fold={open ? "open" : "closed"} data-overflow={overflows && !open ? "" : undefined} className={`hy-fold min-w-0 ${className}`}>
      <div className="hy-fold-box flex flex-col">
        {header}
        <div ref={body} id={id} className={`hy-fold-body ${bodyClassName}`} onScroll={reveal}>
          <div>{children}</div>
        </div>
        {overflows || open ? (
          <button
            ref={toggle}
            type="button"
            // Reste cliquable dans l'éditeur du studio, qui capte les autres clics pour sélectionner la section
            data-hy-live
            aria-expanded={open}
            aria-controls={id}
            onClick={flip}
            className="hy-fold-toggle mt-3 inline-flex min-h-11 items-center gap-2 self-start rounded-[var(--r-pill)] bg-[var(--site-soft)]/70 py-2 pr-4 pl-5 text-[1.02rem] font-semibold text-[var(--site-primary-dark)] transition-colors hover:bg-[var(--site-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-primary)]"
          >
            {open ? "Réduire" : "Lire la suite"}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        ) : null}
        {footer}
      </div>
      {/* Sans script : tout le texte, sans bouton */}
      <noscript>
        <style dangerouslySetInnerHTML={{ __html: ".hy-fold-box{position:static!important}.hy-fold-body{max-height:none!important;-webkit-mask-image:none!important;mask-image:none!important}.hy-fold-toggle{display:none!important}" }} />
      </noscript>
    </div>
  );
}
