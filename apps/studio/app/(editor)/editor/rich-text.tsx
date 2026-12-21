"use client";

import { useEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { clsx } from "clsx";
import { Bold, Heading, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, SquareCheckBig, TriangleAlert } from "lucide-react";
import { FIELD_BOX, FIELD_FOCUS, LABEL, Note, ToolRef } from "./editor-ui";

/**
 * Champ de texte riche du studio : ce qui s'affiche est ce qui paraîtra (vrai
 * gras, vrais liens, vraies listes, vrais titres), sans marqueur visible. Le
 * texte reste stocké dans le format léger que le site sait rendre — `**gras**`,
 * `[lien](adresse)`, lignes « - … » et « 1. … », « ## Titre » — : la zone
 * d'édition le convertit dans les deux sens. Partagé par l'éditeur du site
 * (`section-fields.tsx`) et par l'éditeur d'un article du blog.
 */

/**
 * Mode d'emploi de la barre de mise en forme, sous un champ de texte long :
 * chaque bouton est rappelé par son pictogramme et son nom.
 */
export function FormattingHelp() {
  return (
    <>
      Sélectionnez un passage, puis <ToolRef icon={Bold}>Gras</ToolRef> (Ctrl+B) ou{" "}
      <ToolRef icon={Link2}>Lien</ToolRef> (Ctrl+K). <ToolRef icon={SquareCheckBig}>Coche</ToolRef> ajoute une coche en
      début de ligne ; <ToolRef icon={List}>Puces</ToolRef> et <ToolRef icon={ListOrdered}>Numéros</ToolRef> créent une
      liste. Entrée passe à la ligne, une ligne vide sépare deux paragraphes.
    </>
  );
}

/**
 * Compteur de caractères « 52 / 60 » : repère de lisibilité (SECTION_LIMITS),
 * orange au-delà — la saisie n'est pas bloquée (maxLength = limite × 1,5).
 */
/**
 * Longueur « lue » d'un champ : sans les marqueurs de gras `**`, en
 * caractères Unicode (un emoji composé compte 1, pas 2 ou 5).
 */
export function visibleLength(value: string | undefined): number {
  return [...(value ?? "").replace(/\*\*/g, "")].length;
}

export function CharCounter({ length, limit }: { length: number; limit: number }) {
  const over = length > limit;
  return (
    <span
      aria-live="polite"
      className={clsx(
        "inline-flex shrink-0 items-center gap-1 text-xs font-normal ds-tnum",
        // Au-delà du repère : un pictogramme et la graisse doublent la couleur
        over ? "font-semibold text-ds-warning-700" : "text-ds-ink-600",
      )}
      title={over ? `Au-delà de la longueur conseillée (${limit} caractères)` : `Longueur conseillée : ${limit} caractères`}
    >
      {over ? <TriangleAlert size={12} strokeWidth={2.5} aria-hidden /> : null}
      {length} / {limit}
    </span>
  );
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Seuls ces schémas d'URL sont acceptés en lien (jamais javascript: etc.). */
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/|#)/i;
/** Lignes de liste dans le format stocké — mêmes règles que le rendu public. */
const BULLET_LINE = /^[-•]\s+/;
const NUMBER_LINE = /^\d{1,2}[.)]\s+/; // 1-2 chiffres : « 1993. Année… » reste du texte

/** `[texte](adresse)` : un lien du format stocké. */
const LINK_TOKEN = /(\[[^\]\n]+\]\([^)\s]+\))/g;

/**
 * Italique du Markdown d'un article (`*mot*` ou `_mot_`) → `<em>`. Le
 * marqueur doit toucher le mot et ne pas être collé à une lettre voisine :
 * « 5 * 3 » ou « nom_de_fichier » restent du texte.
 */
function italicsToHtml(text: string): string {
  return text
    .replace(/(^|[^\w*])\*(?!\s)([^*\n]*[^*\s])\*(?![\w*])/g, "$1<em>$2</em>")
    .replace(/(^|[^\w_])_(?!\s)([^_\n]*[^_\s])_(?![\w_])/g, "$1<em>$2</em>");
}

/**
 * Une ligne stockée → HTML inline : gras d'abord, [liens](url) dans chaque
 * segment ; en mode article, l'italique aussi (jamais dans l'adresse d'un lien).
 */
function lineToHtml(line: string, article = false): string {
  const linkify = (s: string) =>
    s
      .split(LINK_TOKEN)
      .map((token, index) => {
        // Les jetons impairs sont des liens (groupe capturant du découpage)
        if (index % 2 === 0) return article ? italicsToHtml(token) : token;
        const match = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(token);
        if (!match) return token;
        const [, label = "", url = ""] = match;
        return SAFE_LINK.test(url) ? `<a href="${url}">${article ? italicsToHtml(label) : label}</a>` : token;
      })
      .join("");
  return escapeHtml(line)
    .split(/(\*\*.+?\*\*)/g)
    .map((part) =>
      part.startsWith("**") && part.endsWith("**")
        ? `<strong>${linkify(part.slice(2, -2))}</strong>`
        : linkify(part),
    )
    .join("");
}

/**
 * Texte stocké → HTML affiché : vrai gras, vrais liens, une div par ligne ;
 * les suites de lignes « - … » / « 1. … » deviennent de vraies listes.
 * `article` : Markdown d'un article de blog — l'italique et les citations
 * (« > … ») s'affichent aussi pour ce qu'ils sont.
 */
export function textToHtml(text: string, withLists = true, withHeadings = false, article = false): string {
  const lines = text.split("\n");
  const html: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (withHeadings) {
      const heading = /^(#{2,3})\s+(.*)$/.exec(line);
      if (heading) {
        const tag = heading[1] === "##" ? "h2" : "h3";
        html.push(`<${tag}>${lineToHtml(heading[2] ?? "", article) || "<br>"}</${tag}>`);
        i++;
        continue;
      }
    }
    // Article : une ligne « > … » est une citation
    if (article) {
      const quote = /^>\s?(.*)$/.exec(line);
      if (quote) {
        html.push(`<blockquote>${lineToHtml(quote[1] ?? "", article) || "<br>"}</blockquote>`);
        i++;
        continue;
      }
    }
    // Une liste numérotée ne démarre qu'à « 1. » : « 3) suite » ou
    // « 10. rue de la République » restent du texte ordinaire.
    const marker = !withLists
      ? null
      : BULLET_LINE.test(line)
        ? BULLET_LINE
        : /^1[.)]\s+/.test(line)
          ? NUMBER_LINE
          : null;
    if (!marker) {
      html.push(`<div>${lineToHtml(line, article) || "<br>"}</div>`);
      i++;
      continue;
    }
    const tag = marker === BULLET_LINE ? "ul" : "ol";
    const items: string[] = [];
    while (i < lines.length && marker.test(lines[i] ?? "")) {
      items.push(`<li>${lineToHtml((lines[i] ?? "").replace(marker, ""), article) || "<br>"}</li>`);
      i++;
    }
    html.push(`<${tag}>${items.join("")}</${tag}>`);
  }
  return html.join("");
}

/** HTML de la zone d'édition → texte stocké (gras **…**, liens [texte](url), listes, titres ; italique *…* et citations « > … » d'un article). */
export function htmlToText(root: HTMLElement): string {
  const inline = (node: Node, inBold: boolean): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof HTMLElement)) return "";
    if (node.tagName === "BR") return "\n";
    if (node.tagName === "A") {
      // Pas de gras à l'intérieur d'un lien (non représentable) ; on écarte
      // les caractères qui casseraient la syntaxe [texte](url).
      const label = Array.from(node.childNodes)
        .map((child) => inline(child, true))
        .join("")
        .replace(/[[\]*]/g, "")
        .replace(/\n+/g, " ")
        .trim();
      const href = (node.getAttribute("href") ?? "")
        .trim()
        .replace(/\(/g, "%28")
        .replace(/\)/g, "%29")
        .replace(/\*/g, "%2A")
        .replace(/\s/g, "%20");
      if (label && SAFE_LINK.test(href)) return `[${label}](${href})`;
      // Libellé inutilisable : on garde au moins l'adresse en texte visible
      return label || node.textContent?.trim() || href;
    }
    const bold = node.tagName === "STRONG" || node.tagName === "B";
    const content = Array.from(node.childNodes)
      .map((child) => inline(child, inBold || bold))
      .join("");
    // Italique (articles) : *…* ligne par ligne, les espaces de bord laissés hors des marqueurs
    if (node.tagName === "EM" || node.tagName === "I") {
      return content
        .split("\n")
        .map((part) => part.replace(/^(\s*)(\S(?:.*\S)?)(\s*)$/, "$1*$2*$3"))
        .join("\n");
    }
    // Un gras imbriqué dans un gras ne rouvre pas de marqueurs ; un gras
    // multi-lignes est refermé puis rouvert à chaque ligne pour rester
    // analysable par les regex mono-lignes.
    if (bold && !inBold && content.trim()) {
      return content
        .split("\n")
        .map((part) => (part.trim() ? `**${part}**` : part))
        .join("\n");
    }
    return content;
  };

  /** <ul>/<ol> → lignes « - … » / « 1. … » (sous-listes aplaties au même niveau). */
  const listToLines = (list: HTMLElement, ordered: boolean): string[] => {
    const out: string[] = [];
    let n = 0;
    for (const child of Array.from(list.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.tagName === "UL" || child.tagName === "OL") {
        out.push(...listToLines(child, child.tagName === "OL"));
        continue;
      }
      if (child.tagName !== "LI") continue;
      let main = "";
      const nested: string[] = [];
      for (const inner of Array.from(child.childNodes)) {
        if (inner instanceof HTMLElement && (inner.tagName === "UL" || inner.tagName === "OL")) {
          nested.push(...listToLines(inner, inner.tagName === "OL"));
        } else {
          main += inline(inner, false);
        }
      }
      const flat = main.replace(/\n+/g, " ").trim();
      if (flat) {
        n++;
        out.push(ordered ? `${n}. ${flat}` : `- ${flat}`);
      }
      out.push(...nested);
    }
    return out;
  };

  /** Lignes d'une citation : son texte, et celui des blocs qu'Entrée y a créés. */
  const quoteLines = (quote: HTMLElement): string[] => {
    const out: string[] = [];
    let current = "";
    const flush = () => {
      if (current.trim()) out.push(...current.split("\n").map((part) => part.trim()).filter(Boolean));
      current = "";
    };
    for (const inner of Array.from(quote.childNodes)) {
      if (inner instanceof HTMLElement && ["DIV", "P", "BLOCKQUOTE"].includes(inner.tagName)) {
        flush();
        out.push(...quoteLines(inner));
      } else {
        current += inline(inner, false);
      }
    }
    flush();
    return out.length > 0 ? out : [""];
  };

  const lines: string[] = [];
  let loose = "";
  const pushLoose = () => {
    if (loose) {
      // Un <br> final (reliquat Firefox) ne doit pas devenir un \n stocké
      lines.push(loose.replace(/\n+$/, ""));
      loose = "";
    }
  };
  /** Un bloc de la zone : liste, citation, titre, ou ligne (`div`, `p`). */
  const pushNode = (node: HTMLElement) => {
    if (node.tagName === "UL" || node.tagName === "OL") {
      lines.push(...listToLines(node, node.tagName === "OL"));
      return;
    }
    if (node.tagName === "BLOCKQUOTE") {
      // Chaque ligne de la citation (retour à la ligne, bloc imbriqué) porte son « > »
      for (const line of quoteLines(node)) lines.push(line ? `> ${line}` : ">");
      return;
    }
    if (/^H[1-6]$/.test(node.tagName)) {
      const level = node.tagName === "H3" || node.tagName === "H4" ? "###" : "##";
      const inner = inline(node, false).replace(/\n+/g, " ").trim();
      lines.push(inner ? `${level} ${inner}` : "");
      return;
    }
    pushBlock(node);
  };
  /**
   * Une ligne. Le navigateur y range parfois d'autres blocs — la liste créée
   * sur cette ligne, puis la ligne tapée en sortant de la liste : tout est
   * rendu dans l'ordre affiché.
   */
  const pushBlock = (block: HTMLElement) => {
    let current = "";
    let produced = false;
    const flush = () => {
      const trimmed = current.replace(/\n+$/, "");
      if (trimmed) {
        lines.push(trimmed);
        produced = true;
      }
      current = "";
    };
    for (const child of Array.from(block.childNodes)) {
      if (child instanceof HTMLElement && ROOT_BLOCKS.test(child.tagName)) {
        flush();
        pushNode(child);
        produced = true;
      } else {
        current += inline(child, false);
      }
    }
    flush();
    // Une ligne vide reste une ligne vide (séparation de deux paragraphes)
    if (!produced) lines.push("");
  };
  for (const child of Array.from(root.childNodes)) {
    if (child instanceof HTMLElement && ROOT_BLOCKS.test(child.tagName)) {
      pushLoose();
      pushNode(child);
      continue;
    }
    loose += inline(child, false);
  }
  pushLoose();
  return lines.join("\n");
}

/**
 * Dépôt (glisser-déposer) forcé en texte brut, inséré au point de dépôt :
 * sans interception, le navigateur insère la version HTML riche (liens,
 * couleurs, listes…) que la sérialisation ne sait pas représenter.
 */
export function dropAsPlainText(
  event: DragEvent<HTMLDivElement>,
  el: HTMLElement | null,
  flatten: boolean,
): boolean {
  event.preventDefault();
  if (!el) return false;
  let text = event.dataTransfer.getData("text/plain");
  if (flatten) text = text.replace(/\s*\n+\s*/g, " ");
  if (!text) return false;
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const selection = window.getSelection();
  if (!selection) return false;
  let range: Range | null = null;
  if (doc.caretRangeFromPoint) {
    range = doc.caretRangeFromPoint(event.clientX, event.clientY);
  } else if (doc.caretPositionFromPoint) {
    const position = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (position) {
      range = document.createRange();
      range.setStart(position.offsetNode, position.offset);
    }
  }
  if (!range || !el.contains(range.startContainer)) {
    range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
  }
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  el.focus();
  document.execCommand("insertText", false, text);
  return true;
}

/**
 * La sélection courante est-elle bien dans cette zone d'édition ? Évite que
 * le bouton B d'un champ mette en gras le texte sélectionné dans un autre
 * (execCommand agit sur la sélection globale du document).
 */
function selectionInside(el: HTMLElement | null): boolean {
  const selection = window.getSelection();
  return Boolean(
    el && selection && selection.rangeCount > 0 && el.contains(selection.anchorNode),
  );
}

// ─── Commandes de mise en forme (partagées par tous les champs riches) ────────

/** La sélection touche-t-elle un lien de la zone ? */
function selectionInLink(el: HTMLElement): boolean {
  const selection = window.getSelection();
  const inLink = (start: Node | null): boolean => {
    let n: Node | null = start;
    while (n && n !== el) {
      if (n instanceof HTMLAnchorElement) return true;
      n = n.parentNode;
    }
    return false;
  };
  return Boolean(selection && (inLink(selection.anchorNode) || inLink(selection.focusNode)));
}

export function toggleBoldCmd(el: HTMLElement | null): boolean {
  if (!el || !selectionInside(el)) return false;
  // Le gras à l'intérieur d'un lien n'est pas représentable dans le format
  // stocké : on refuse plutôt que d'afficher un état qui ne serait pas gardé.
  if (selectionInLink(el)) return false;
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand("bold");
  return true;
}

/** Italique sur la sélection (articles) — refusé dans un lien, comme le gras. */
export function toggleItalicCmd(el: HTMLElement | null): boolean {
  if (!el || !selectionInside(el)) return false;
  if (selectionInLink(el)) return false;
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand("italic");
  return true;
}

/**
 * Transforme la ligne courante en citation (« > … ») — ou l'inverse. Le bloc
 * est remplacé à la main : selon le navigateur, `formatBlock` imbrique ou
 * remplace, et ne sait pas défaire une citation.
 */
function toggleQuoteCmd(el: HTMLElement | null): boolean {
  if (!el || !selectionInside(el)) return false;
  const selection = window.getSelection();
  let node: Node | null = selection?.anchorNode ?? null;
  while (node && node.parentNode !== el) node = node.parentNode;
  if (!node) return false;
  if (!(node instanceof HTMLElement)) {
    // Texte flottant à la racine : il devient d'abord une ligne
    const wrapper = document.createElement("div");
    el.replaceChild(wrapper, node);
    wrapper.appendChild(node);
    node = wrapper;
  }
  const from = node as HTMLElement;
  // Ni titre ni liste en citation
  if (!["DIV", "P", "BLOCKQUOTE"].includes(from.tagName)) return false;
  const to = document.createElement(from.tagName === "BLOCKQUOTE" ? "div" : "blockquote");
  while (from.firstChild) to.appendChild(from.firstChild);
  from.replaceWith(to);
  // Les nœuds ont changé de parent : le curseur est reposé à la fin de la ligne
  if (selection) {
    const range = document.createRange();
    range.selectNodeContents(to);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return true;
}

function toggleListCmd(el: HTMLElement | null, ordered: boolean): boolean {
  if (!selectionInside(el)) return false;
  document.execCommand(ordered ? "insertOrderedList" : "insertUnorderedList");
  return true;
}

/** Lien hypertexte sur la sélection — ou retrait du lien sous le curseur. */
export function toggleLinkCmd(el: HTMLElement | null): boolean {
  if (!el || !selectionInside(el)) return false;
  const selection = window.getSelection();
  if (!selection) return false;
  let node: Node | null = selection.anchorNode;
  let anchor: HTMLAnchorElement | null = null;
  while (node && node !== el) {
    if (node instanceof HTMLAnchorElement) {
      anchor = node;
      break;
    }
    node = node.parentNode;
  }
  if (anchor) {
    const range = document.createRange();
    range.selectNodeContents(anchor);
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("unlink");
    return true;
  }
  if (selection.isCollapsed) {
    window.alert("Sélectionnez d'abord le texte à transformer en lien.");
    return false;
  }
  const input = window.prompt("Adresse du lien (https://… ou /page-du-site)");
  const trimmed = input?.trim();
  if (!trimmed) return false;
  const url = SAFE_LINK.test(trimmed) ? trimmed : `https://${trimmed}`;
  document.execCommand("createLink", false, url);
  return true;
}

/**
 * Transforme la ligne courante en titre — « ## … » (`h2`) ou « ### … »
 * (`h3`) — ou la rend au texte courant si elle est déjà à ce niveau.
 */
function toggleHeadingCmd(el: HTMLElement | null, level: "h2" | "h3" = "h2"): boolean {
  if (!el || !selectionInside(el)) return false;
  const selection = window.getSelection();
  let node: Node | null = selection?.anchorNode ?? null;
  let current: string | null = null;
  while (node && node !== el) {
    if (node instanceof HTMLElement) {
      if (/^H[1-6]$/.test(node.tagName)) current = node.tagName.toLowerCase();
      if (node.tagName === "LI") return false; // pas de titre dans une liste
    }
    node = node.parentNode;
  }
  document.execCommand("formatBlock", false, current === level ? "div" : level);
  return true;
}

/** Blocs qui peuvent être enfants directs d'une zone d'édition : lignes, listes, titres, citations. */
const ROOT_BLOCKS = /^(DIV|P|UL|OL|H[1-6]|BLOCKQUOTE)$/;

/** Préfixe/retire « ✅ » sur la ou les lignes couvertes par la sélection. */
function toggleCheckCmd(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.children.length === 0) el.innerHTML = "<div><br></div>";
  // Reliquat d'une liste retirée : du texte flottant à la racine — on
  // l'enveloppe dans un <div> pour qu'il redevienne une ligne cochable
  // (les nœuds sont déplacés, pas recréés : la sélection reste valide).
  // Titres et citations sont des blocs à part entière : les envelopper les
  // ferait redevenir du texte courant à l'enregistrement.
  const isBlock = (node: Node) => node instanceof HTMLElement && ROOT_BLOCKS.test(node.tagName);
  for (const node of Array.from(el.childNodes)) {
    if (node.parentNode !== el) continue; // déjà absorbé par un wrapper précédent
    if (isBlock(node)) continue;
    const wrapper = document.createElement("div");
    node.replaceWith(wrapper);
    wrapper.appendChild(node);
    // Regroupe les nœuds inline consécutifs dans la même ligne
    while (wrapper.nextSibling && !isBlock(wrapper.nextSibling)) {
      wrapper.appendChild(wrapper.nextSibling);
    }
  }
  // Une « ligne » est un enfant direct… ou un <li> à l'intérieur d'une liste :
  // insérer le ✅ dans le <li> (jamais directement dans le <ul>, que la
  // sérialisation ignorerait).
  const blocks: HTMLElement[] = [];
  for (const child of Array.from(el.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.tagName === "UL" || child.tagName === "OL") {
      for (const li of Array.from(child.querySelectorAll("li"))) blocks.push(li);
    } else {
      blocks.push(child);
    }
  }
  const selection = window.getSelection();
  const blockOf = (start: Node | null): HTMLElement | null => {
    let n: Node | null = start;
    while (n && n !== el) {
      if (n instanceof HTMLElement && blocks.includes(n)) return n;
      n = n.parentNode;
    }
    return null;
  };
  let a = selection ? blockOf(selection.anchorNode) : null;
  let f = selection ? blockOf(selection.focusNode) : null;
  if (!a && !f) return false;
  a = a ?? f;
  f = f ?? a;
  const ia = blocks.indexOf(a as HTMLElement);
  const io = blocks.indexOf(f as HTMLElement);
  const covered = blocks.slice(Math.min(ia, io), Math.max(ia, io) + 1);
  const filled = covered.filter((b) => (b.textContent ?? "").trim().length > 0);
  if (filled.length === 0) return false;
  const allChecked = filled.every((b) => (b.textContent ?? "").trimStart().startsWith("✅"));
  for (const b of filled) {
    if (allChecked) {
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      const t = walker.nextNode() as Text | null;
      if (t) t.data = t.data.replace(/^\s*✅\s?/, "");
    } else if (!(b.textContent ?? "").trimStart().startsWith("✅")) {
      b.insertBefore(document.createTextNode("✅ "), b.firstChild);
    }
  }
  return true;
}

/** Styles des éléments riches à l'intérieur des zones d'édition. */
const EDITABLE_RICH_CLASSES =
  "[&_h2]:mt-3 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-2 [&_h3]:text-base [&_h3]:font-bold [&_a]:cursor-text [&_a]:text-ds-brand-700 [&_a]:underline [&_b]:font-semibold [&_strong]:font-semibold [&_em]:italic [&_i]:italic [&_blockquote]:my-1 [&_blockquote]:border-l-4 [&_blockquote]:border-ds-ink-300 [&_blockquote]:pl-3 [&_blockquote]:text-ds-ink-700 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5";

/** Zone d'édition (`contentEditable`) : la boîte d'un champ, interligne aéré. */
export const EDITABLE_BOX = clsx(FIELD_BOX, FIELD_FOCUS, "leading-relaxed", EDITABLE_RICH_CLASSES);

/**
 * Barre d'outils commune des champs riches : gras, coche ✅, lien, listes.
 * `getEl` fournit la zone d'édition ; `onApplied` resérialise après une
 * commande réussie. Boutons sur onMouseDown + preventDefault pour que la
 * sélection reste active.
 */
export function RichToolbar({
  getEl,
  onApplied,
  lists,
  headings,
  article,
}: {
  getEl: () => HTMLElement | null;
  onApplied: () => void;
  lists?: boolean;
  headings?: boolean;
  /** Article de blog : sous-titres (« ### … »), italique et citation en plus */
  article?: boolean;
}) {
  const btn =
    "inline-grid h-8 w-9 shrink-0 place-items-center rounded-[0.625rem] bg-white text-ds-ink-700 inset-ring inset-ring-ds-ink-300 ds-focus ds-press hover:bg-ds-section-tint hover:text-ds-section-ink hover:inset-ring-ds-section-line pointer-coarse:size-11";
  const apply =
    (command: (el: HTMLElement | null) => boolean) =>
    (event: { preventDefault: () => void; button: number }) => {
      event.preventDefault();
      if (event.button !== 0) return; // clic gauche uniquement
      if (command(getEl())) onApplied();
    };
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Mise en forme">
      {headings ? (
        <button
          type="button"
          title="Transformer la ligne en titre de section"
          aria-label="Transformer la ligne en titre de section"
          onMouseDown={apply((el) => toggleHeadingCmd(el, "h2"))}
          className={btn}
        >
          {article ? <Heading2 size={17} strokeWidth={2.25} aria-hidden /> : <Heading size={16} strokeWidth={2.5} aria-hidden />}
        </button>
      ) : null}
      {headings && article ? (
        <button
          type="button"
          title="Transformer la ligne en sous-titre"
          aria-label="Transformer la ligne en sous-titre"
          onMouseDown={apply((el) => toggleHeadingCmd(el, "h3"))}
          className={btn}
        >
          <Heading3 size={17} strokeWidth={2.25} aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        title="Mettre la sélection en gras (Ctrl+B)"
        aria-label="Mettre la sélection en gras"
        onMouseDown={apply(toggleBoldCmd)}
        className={btn}
      >
        <Bold size={16} strokeWidth={2.75} aria-hidden />
      </button>
      {article ? (
        <button
          type="button"
          title="Mettre la sélection en italique (Ctrl+I)"
          aria-label="Mettre la sélection en italique"
          onMouseDown={apply(toggleItalicCmd)}
          className={btn}
        >
          <Italic size={16} strokeWidth={2.5} aria-hidden />
        </button>
      ) : null}
      {/* Le bouton porte une icône ; le caractère inséré dans le texte du site reste « ✅ » (toggleCheckCmd) */}
      <button
        type="button"
        title="Transformer la ligne en coche"
        aria-label="Transformer la ligne en coche"
        onMouseDown={apply(toggleCheckCmd)}
        className={btn}
      >
        <SquareCheckBig size={16} strokeWidth={2.25} aria-hidden />
      </button>
      <button
        type="button"
        title="Lien hypertexte sur la sélection (Ctrl+K)"
        aria-label="Ajouter ou retirer un lien hypertexte"
        onMouseDown={apply(toggleLinkCmd)}
        className={btn}
      >
        <Link2 size={16} strokeWidth={2.25} aria-hidden />
      </button>
      {lists ? (
        <>
          <button
            type="button"
            title="Liste à puces"
            aria-label="Liste à puces"
            onMouseDown={apply((el) => toggleListCmd(el, false))}
            className={btn}
          >
            <List size={16} strokeWidth={2.25} aria-hidden />
          </button>
          <button
            type="button"
            title="Liste numérotée"
            aria-label="Liste numérotée"
            onMouseDown={apply((el) => toggleListCmd(el, true))}
            className={btn}
          >
            <ListOrdered size={16} strokeWidth={2.25} aria-hidden />
          </button>
        </>
      ) : null}
      {article ? (
        <button
          type="button"
          title="Transformer la ligne en citation"
          aria-label="Transformer la ligne en citation"
          onMouseDown={apply(toggleQuoteCmd)}
          className={btn}
        >
          <Quote size={15} strokeWidth={2.25} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Entrée à la fin d'une citation : la ligne suivante est du texte courant
 * (le navigateur, lui, ouvrirait une seconde citation — une citation tient
 * d'ordinaire en une phrase). Ailleurs dans la citation, Entrée la coupe en
 * deux comme partout. Renvoie true si la touche a été prise en charge.
 */
function leaveQuoteOnEnter(el: HTMLElement | null): boolean {
  const selection = window.getSelection();
  if (!el || !selection || !selection.isCollapsed || !selectionInside(el)) return false;
  let quote: Node | null = selection.anchorNode;
  while (quote && quote.parentNode !== el) quote = quote.parentNode;
  if (!(quote instanceof HTMLElement) || quote.tagName !== "BLOCKQUOTE") return false;
  // Rien après le curseur dans la citation : il est à la fin
  const rest = document.createRange();
  rest.selectNodeContents(quote);
  rest.setStart(selection.anchorNode!, selection.anchorOffset);
  if (rest.toString().trim() !== "") return false;
  const line = document.createElement("div");
  line.appendChild(document.createElement("br"));
  quote.after(line);
  const caret = document.createRange();
  caret.setStart(line, 0);
  caret.collapse(true);
  selection.removeAllRanges();
  selection.addRange(caret);
  return true;
}

/**
 * Markdown d'un article : une ligne de texte posée juste sous une liste ou
 * une citation y serait rattachée au rendu (« continuation paresseuse »).
 * Une ligne vide les sépare, comme l'écran les montre.
 */
export function separateBlocks(text: string): string {
  const isList = (line: string) => BULLET_LINE.test(line) || NUMBER_LINE.test(line);
  const isQuote = (line: string) => line.startsWith(">");
  const lines = text.split("\n");
  const out: string[] = [];
  lines.forEach((line, index) => {
    out.push(line);
    const next = lines[index + 1];
    if (next === undefined || next.trim() === "") return;
    if ((isList(line) && !isList(next)) || (isQuote(line) && !isQuote(next))) out.push("");
  });
  return out.join("\n");
}

/**
 * Champ texte riche à valeur simple (string), même mécanique WYSIWYG que le
 * champ Paragraphe : le gras s'affiche en gras et se stocke en **marqueurs**.
 * `multiline` autorise Entrée quand le site affiche les retours à la ligne
 * (whitespace-pre-line) ; sinon les retours sont remplacés par des espaces,
 * comme le rendu public le ferait de toute façon.
 */
export function RichField({
  label,
  value,
  onChange,
  multiline = false,
  headings = false,
  article = false,
  hint,
  minHeight = "min-h-11",
  labelClassName = LABEL,
  limit,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  /** true : lignes « ## … » éditées comme de vrais titres (bouton Titre) */
  headings?: boolean;
  /**
   * Markdown d'un article de blog : titres et sous-titres, italique,
   * citations (« > … ») en plus du reste ; implique `multiline` et `headings`.
   */
  article?: boolean;
  hint?: ReactNode;
  /** Classes de hauteur de la zone d'édition (hauteur minimale ; maximale et défilement pour un texte long) */
  minHeight?: string;
  /** Classes du libellé, pour l'accorder aux autres champs d'un écran hors de l'éditeur du site */
  labelClassName?: string;
  /** Longueur conseillée : affiche un compteur (sans bloquer la saisie) */
  limit?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | null>(null);

  // Injection initiale, puis resynchronisation seulement quand la valeur
  // change ailleurs (changement de page, suppression d'un élément de liste).
  useEffect(() => {
    const el = ref.current;
    if (!el || lastEmitted.current === value) return;
    // Mono-ligne : pas de listes — « 2. Consultation » reste du texte
    el.innerHTML = textToHtml(value, multiline, headings, article);
    lastEmitted.current = value;
  }, [value, multiline, headings, article]);

  function emit() {
    const el = ref.current;
    if (!el) return;
    let text = htmlToText(el);
    if (!multiline) text = text.replace(/\s*\n+\s*/g, " ");
    // Markdown (react-markdown) : un simple retour à la ligne dans un
    // paragraphe doit devenir un saut dur (deux espaces finaux), sinon le
    // site recolle les lignes que l'éditeur montre séparées.
    // Article : une liste ou une citation suivie d'une ligne de texte en est
    // séparée par une ligne vide, sinon le Markdown rattacherait ce texte au
    // dernier élément de la liste ou à la citation.
    if (article) text = separateBlocks(text);
    if (headings) text = text.replace(/(\S)\n(?=\S)/g, "$1  \n");
    // Un champ vidé doit stocker "" (Firefox laisse un <br> résiduel qui
    // deviendrait sinon un espace) : le rendu public masque les champs vides.
    if (!text.trim()) text = "";
    lastEmitted.current = text;
    onChange(text);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === "b") {
        event.preventDefault();
        if (toggleBoldCmd(ref.current)) emit();
        return;
      }
      if (key === "k") {
        event.preventDefault();
        if (toggleLinkCmd(ref.current)) emit();
        return;
      }
      // Italique : seulement dans un article. Ailleurs, comme le souligné, il ne fait pas partie du format
      if (key === "i" && article) {
        event.preventDefault();
        if (toggleItalicCmd(ref.current)) emit();
        return;
      }
      if (key === "i" || key === "u") {
        event.preventDefault();
        return;
      }
    }
    if (!multiline && event.key === "Enter") event.preventDefault();
    if (article && event.key === "Enter" && !event.shiftKey && leaveQuoteOnEnter(ref.current)) {
      event.preventDefault();
      emit();
    }
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    // Collage en texte brut : pas de HTML importé de Word ou d'ailleurs
    event.preventDefault();
    let text = event.clipboardData.getData("text/plain");
    if (!multiline) text = text.replace(/\s*\n+\s*/g, " ");
    document.execCommand("insertText", false, text);
    emit();
  }

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5">
        <p className={clsx("flex flex-wrap items-baseline gap-x-2", labelClassName)}>
          {label}
          {limit !== undefined ? <CharCounter length={visibleLength(value)} limit={limit} /> : null}
        </p>
        <RichToolbar getEl={() => ref.current} onApplied={emit} lists={multiline} headings={headings} article={article} />
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        aria-label={label}
        onInput={emit}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={(event) => {
          if (dropAsPlainText(event, ref.current, !multiline)) emit();
        }}
        className={clsx(minHeight, EDITABLE_BOX)}
      />
      {hint ? <Note className="mt-2">{hint}</Note> : null}
    </div>
  );
}
