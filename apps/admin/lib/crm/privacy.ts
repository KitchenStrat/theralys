/**
 * Ce qu'un commercial lit des autres personnes de l'équipe : rien qui les
 * nomme. Son espace ne montre que son propre nom ; un collègue y est « un
 * autre commercial », l'admin « votre responsable ». L'admin, lui, lit tout.
 * Module sans dépendance serveur : les lectures s'en servent avant d'envoyer
 * quoi que ce soit au navigateur, les tests le vérifient.
 */

import type { CrmViewer } from "./access";

/** Une personne citée dans une fiche ou une question : identifiant, nom et rôle (null : compte supprimé). */
export type PersonRef = { id: string | null; name: string | null; role: string | null };

export const OTHER_REP = "un autre commercial";
export const MANAGER = "votre responsable";

/** Début de la ligne d'historique inscrite quand une fiche est attribuée à un commercial (`assignContacts`). */
export const ASSIGNED_PREFIX = "Attribué à ";

/**
 * Nom à montrer pour l'auteur d'une ligne d'historique. Admin : le nom réel.
 * Commercial : le sien pour ce qu'il a écrit lui-même (l'écran dit « vous »),
 * sinon le rôle de l'auteur, jamais son nom.
 */
export function authorLabel(viewer: CrmViewer, author: PersonRef): string | null {
  if (viewer.role === "admin") return author.name;
  if (!author.id) return null;
  if (author.id === viewer.id) return author.name;
  return author.role === "admin" ? MANAGER : OTHER_REP;
}

/**
 * Identifiant d'auteur envoyé au navigateur : le sien pour un commercial
 * (il sert à dire « vous » et à retirer ses propres lignes), rien pour celles
 * des autres.
 */
export function authorIdFor(viewer: CrmViewer, authorId: string | null): string | null {
  return viewer.role === "admin" || authorId === viewer.id ? authorId : null;
}

/**
 * Texte d'une ligne d'historique. Une attribution nomme le commercial qui a
 * reçu la fiche : un commercial n'y lit que la sienne, celle d'un collègue
 * (la fiche lui a appartenu avant) devient « Attribué à un autre commercial ».
 */
export function activityBodyFor(viewer: CrmViewer, activity: { kind: string; body: string }, viewerName: string | null): string {
  if (viewer.role === "admin" || activity.kind !== "system" || !activity.body.startsWith(ASSIGNED_PREFIX)) return activity.body;
  const named = activity.body.slice(ASSIGNED_PREFIX.length).trim();
  return viewerName !== null && named === viewerName.trim() ? activity.body : `${ASSIGNED_PREFIX}${OTHER_REP}`;
}

/**
 * Auteur d'une fiche de la base de questions, commune à l'équipe. Admin : le
 * nom réel. Commercial : le sien, « votre responsable » pour une fiche de
 * l'admin, et rien pour la question d'un collègue — la base est partagée,
 * pas le nom de ceux qui l'alimentent.
 */
export function knowledgeAuthorFor(viewer: CrmViewer, author: PersonRef): string | null {
  if (viewer.role === "admin") return author.name;
  if (!author.id) return null;
  if (author.id === viewer.id) return author.name;
  return author.role === "admin" ? MANAGER : null;
}
