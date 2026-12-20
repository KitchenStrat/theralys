/**
 * Identité visuelle des étapes du CRM : une couleur et une icône par étape,
 * les mêmes partout (pipeline, liste, fiche, corbeille).
 *
 * La couleur suit l'étape, jamais son rang. Les trois rappels partagent une
 * famille (orangés, de plus en plus soutenus), chaque rendez-vous a sa
 * teinte, et son annulation la même icône barrée dans un gris neutre.
 * « Pas intéressé », « Signature » et « Résiliation » portent les couleurs
 * d'état (échec, réussite, perte), toujours accompagnées de leur icône et de
 * leur libellé. Toutes tiennent un contraste d'au moins 3:1 sur fond blanc.
 */

import { CalendarCheck, CalendarX, CircleX, Inbox, PhoneCall, Trophy, UserMinus, type LucideIcon } from "lucide-react";
import type { CrmStage } from "./model";

export const STAGE_COLOR: Record<CrmStage, string> = {
  new: "#0e97dd",
  callback1: "#d9641c",
  callback2: "#c2570f",
  callback3: "#a3470c",
  lost: "#dc2626",
  r1: "#6a5fd6",
  r1_cancelled: "#7c8591",
  r2: "#0a9d8f",
  r2_cancelled: "#7c8591",
  r3: "#b98300",
  r3_cancelled: "#7c8591",
  won: "#16a34a",
  churned: "#be185d",
};

export const STAGE_ICON: Record<CrmStage, LucideIcon> = {
  new: Inbox,
  callback1: PhoneCall,
  callback2: PhoneCall,
  callback3: PhoneCall,
  lost: CircleX,
  r1: CalendarCheck,
  r1_cancelled: CalendarX,
  r2: CalendarCheck,
  r2_cancelled: CalendarX,
  r3: CalendarCheck,
  r3_cancelled: CalendarX,
  won: Trophy,
  churned: UserMinus,
};

/** Fonds d'avatar : des teintes douces, sans rapport avec les étapes (elles ne disent que « une autre personne »). */
const AVATAR_TINTS = [
  { background: "#ddf0fd", color: "#0b5280" },
  { background: "#e6e3fb", color: "#4a3fa8" },
  { background: "#d9f2ee", color: "#0b6b62" },
  { background: "#fdebd9", color: "#9a4a12" },
  { background: "#fbe1ef", color: "#9a2f6c" },
  { background: "#e6eff7", color: "#375063" },
] as const;

type Named = { firstName: string; lastName: string; company: string };

/** Une ou deux initiales : celles de la personne, sinon celles du cabinet. */
export function initialsOf(contact: Named): string {
  const person = [contact.firstName, contact.lastName].map((part) => part.trim()).filter(Boolean);
  const words = person.length > 0 ? person : contact.company.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("");
  return letters.toUpperCase() || "?";
}

/** Teinte d'avatar stable pour un même prospect. */
export function avatarTint(contact: Named): { background: string; color: string } {
  const key = `${contact.firstName}${contact.lastName}${contact.company}`;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  return AVATAR_TINTS[hash % AVATAR_TINTS.length]!;
}
