import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { CrmViewer } from "./access";
import type { CrmContact } from "@theralys/db";
import { portfolioScope } from "./dashboard";
import { forSales } from "./data";
import { UNASSIGNED } from "./filters";
import { ASSIGNED_PREFIX, MANAGER, OTHER_REP, activityBodyFor, authorIdFor, authorLabel, knowledgeAuthorFor } from "./privacy";
import { taskScope } from "./tasks";

const ADMIN: CrmViewer = { id: "7b6e92c0-a7d3-4f96-9230-c5ad737bd0dc", role: "admin" };
const JULIE: CrmViewer = { id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", role: "sales" };
const MARC: CrmViewer = { id: "11111111-2222-4333-8444-555555555555", role: "sales" };

const julie = { id: JULIE.id, name: "Julie Martin", role: "sales" };
const marc = { id: MARC.id, name: "Marc Leroy", role: "sales" };
const boss = { id: ADMIN.id, name: "Nadia Benali", role: "admin" };
const gone = { id: null, name: null, role: null };

describe("ce qu'un commercial lit des autres : jamais leur nom", () => {
  it("historique d'une fiche — l'admin lit le nom de chacun", () => {
    for (const author of [julie, marc, boss]) expect(authorLabel(ADMIN, author)).toBe(author.name);
    expect(authorLabel(ADMIN, gone)).toBeNull();
  });

  it("historique d'une fiche — un commercial ne lit que son nom ; les autres sont désignés par leur rôle", () => {
    expect(authorLabel(JULIE, julie)).toBe("Julie Martin");
    expect(authorLabel(JULIE, marc)).toBe(OTHER_REP);
    expect(authorLabel(JULIE, boss)).toBe(MANAGER);
    expect(authorLabel(JULIE, gone)).toBeNull();
    // Aucun nom d'autrui ne sort, quel que soit l'auteur
    for (const author of [marc, boss]) expect(authorLabel(JULIE, author)).not.toContain(author.name);
  });

  it("identifiant d'auteur : le sien seulement (pour dire « vous » et retirer ses lignes)", () => {
    expect(authorIdFor(JULIE, JULIE.id)).toBe(JULIE.id);
    expect(authorIdFor(JULIE, MARC.id)).toBeNull();
    expect(authorIdFor(JULIE, ADMIN.id)).toBeNull();
    expect(authorIdFor(JULIE, null)).toBeNull();
    expect(authorIdFor(ADMIN, MARC.id)).toBe(MARC.id);
  });

  it("ligne d'attribution : un commercial n'y lit que la sienne", () => {
    const toMarc = { kind: "system", body: `${ASSIGNED_PREFIX}Marc Leroy` };
    const toJulie = { kind: "system", body: `${ASSIGNED_PREFIX}Julie Martin` };
    // La fiche a appartenu à Marc avant d'être confiée à Julie
    expect(activityBodyFor(JULIE, toMarc, "Julie Martin")).toBe("Attribué à un autre commercial");
    expect(activityBodyFor(JULIE, toJulie, "Julie Martin")).toBe("Attribué à Julie Martin");
    // Sans nom connu pour elle-même, rien n'est tenu pour sien
    expect(activityBodyFor(JULIE, toJulie, null)).toBe("Attribué à un autre commercial");
    // L'admin lit tout
    expect(activityBodyFor(ADMIN, toMarc, null)).toBe("Attribué à Marc Leroy");
  });

  it("les autres lignes ne sont pas touchées : notes, étapes, autres lignes automatiques", () => {
    expect(activityBodyFor(JULIE, { kind: "note", body: "Attribué à Marc Leroy, d'après lui" }, "Julie Martin")).toBe("Attribué à Marc Leroy, d'après lui");
    expect(activityBodyFor(JULIE, { kind: "stage", body: "À contacter → R1" }, "Julie Martin")).toBe("À contacter → R1");
    expect(activityBodyFor(JULIE, { kind: "system", body: "Attribution retirée" }, "Julie Martin")).toBe("Attribution retirée");
    expect(activityBodyFor(JULIE, { kind: "system", body: "Démo créée : Cabinet Durand" }, "Julie Martin")).toBe("Démo créée : Cabinet Durand");
  });

  it("base de questions, commune à l'équipe : le nom d'un collègue n'y paraît pas", () => {
    expect(knowledgeAuthorFor(JULIE, julie)).toBe("Julie Martin");
    expect(knowledgeAuthorFor(JULIE, marc)).toBeNull();
    expect(knowledgeAuthorFor(JULIE, boss)).toBe(MANAGER);
    expect(knowledgeAuthorFor(JULIE, gone)).toBeNull();
    expect(knowledgeAuthorFor(ADMIN, marc)).toBe("Marc Leroy");
  });
});

describe("la fiche qu'un commercial reçoit", () => {
  it("garde tout ce qu'il travaille, sans les rattachements que seul l'admin gère", () => {
    const contact = {
      id: "b6bed027-6656-4734-926f-501605751fdc",
      firstName: "Léa",
      lastName: "Durand",
      ownerId: JULIE.id,
      stage: "r1",
      notes: "À rappeler mardi",
      importId: "f0000000-0000-4000-8000-000000000001",
      leadId: "f0000000-0000-4000-8000-000000000002",
      prospectId: "f0000000-0000-4000-8000-000000000003",
      siteId: "f0000000-0000-4000-8000-000000000004",
    } as unknown as CrmContact;
    const received = forSales(contact);
    expect(received).toMatchObject({ id: contact.id, firstName: "Léa", lastName: "Durand", ownerId: JULIE.id, stage: "r1", notes: "À rappeler mardi" });
    expect([received.importId, received.leadId, received.prospectId, received.siteId]).toEqual([null, null, null, null]);
    // La fiche d'origine n'est pas modifiée
    expect(contact.importId).toBe("f0000000-0000-4000-8000-000000000001");
  });
});

/** La requête telle qu'elle part à Postgres : texte et paramètres. */
const render = (condition: SQL | undefined) => (condition ? new PgDialect().sqlToQuery(condition) : { sql: "", params: [] as unknown[] });

/** Tous les propriétaires auxquels la requête est bornée (un seul attendu pour un commercial). */
function ownerBounds(condition: SQL | undefined): unknown[] {
  const { sql, params } = render(condition);
  return [...sql.matchAll(/"crm_contacts"\."owner_id" = \$(\d+)/g)].map((match) => params[Number(match[1]) - 1]);
}

describe("tâches et tableau de bord : la portée d'un commercial ne se choisit pas dans l'adresse", () => {
  it("tâches — un commercial n'obtient que celles de ses fiches, même en demandant celles d'un collègue ou les non attribuées", () => {
    for (const asked of [null, MARC.id, ADMIN.id, UNASSIGNED]) {
      expect(ownerBounds(taskScope(JULIE, asked)), String(asked)).toEqual([JULIE.id]);
      expect(render(taskScope(JULIE, asked)).sql, String(asked)).not.toContain("is null");
      expect(render(taskScope(JULIE, asked)).params, String(asked)).toContain("trash:%");
    }
  });

  it("tâches — l'admin voit l'équipe, un commercial de son choix, ou les fiches non attribuées", () => {
    expect(ownerBounds(taskScope(ADMIN, null))).toEqual([]);
    expect(ownerBounds(taskScope(ADMIN, MARC.id))).toEqual([MARC.id]);
    expect(render(taskScope(ADMIN, UNASSIGNED)).sql).toContain('"crm_contacts"."owner_id" is null');
  });

  it("tableau de bord — un commercial n'obtient que son portefeuille, quoi qu'il demande", () => {
    for (const asked of [null, MARC.id, ADMIN.id, UNASSIGNED]) {
      expect(ownerBounds(portfolioScope(JULIE, asked)), String(asked)).toEqual([JULIE.id]);
      expect(render(portfolioScope(JULIE, asked)).sql, String(asked)).not.toContain("is null");
    }
    expect(ownerBounds(portfolioScope(MARC, JULIE.id))).toEqual([MARC.id]);
  });

  it("tableau de bord — l'admin choisit : l'équipe, un commercial, ou les fiches non attribuées", () => {
    expect(ownerBounds(portfolioScope(ADMIN, null))).toEqual([]);
    expect(ownerBounds(portfolioScope(ADMIN, JULIE.id))).toEqual([JULIE.id]);
    expect(render(portfolioScope(ADMIN, UNASSIGNED)).sql).toContain('"crm_contacts"."owner_id" is null');
  });
});
