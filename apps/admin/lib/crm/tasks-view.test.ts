import { describe, expect, it } from "vitest";
import { dueInstantFromInput, dueLabel, dueState, hasDueTime, taskHasTime } from "./format";
import { addDays, countPeriods, dayKey, groupOf, groupTasks, inPeriod, monthGrid, monthLabel, monthRange, parseMonth, shiftMonth, tasksByDay, taskState, weekdayIndex } from "./tasks-view";

// Lundi 21 décembre 2026, 15 h à Paris (14 h UTC)
const now = new Date("2026-12-21T14:00:00Z");
const task = (date: string, time = "", body = "Rappeler") => ({ dueAt: dueInstantFromInput(date, time), body });

describe("échéances avec ou sans heure", () => {
  it("un jour seul est rangé à midi pile, heure de Paris : il n'a pas d'heure", () => {
    expect(dueInstantFromInput("2026-12-21", "")).toBe("2026-12-21T11:00:00.000Z");
    expect(dueInstantFromInput("2026-07-21", "")).toBe("2026-07-21T10:00:00.000Z");
    expect(hasDueTime(new Date("2026-12-21T11:00:00.000Z"))).toBe(false);
    expect(hasDueTime(new Date("2026-07-21T10:00:00.000Z"))).toBe(false);
  });

  it("une heure précisée est lue à l'heure de Paris, été comme hiver", () => {
    expect(dueInstantFromInput("2026-12-21", "14:30")).toBe("2026-12-21T13:30:00.000Z");
    expect(dueInstantFromInput("2026-07-21", "09:00")).toBe("2026-07-21T07:00:00.000Z");
    expect(hasDueTime(new Date("2026-12-21T13:30:00.000Z"))).toBe(true);
    // Changement d'heure du 25 octobre 2026 : 9 h est à l'heure d'hiver
    expect(dueInstantFromInput("2026-10-25", "09:00")).toBe("2026-10-25T08:00:00.000Z");
    expect(dueInstantFromInput("2026-03-29", "09:00")).toBe("2026-03-29T07:00:00.000Z");
  });

  it("une heure précisée à midi reste une échéance avec heure (décalée d'une seconde)", () => {
    const noon = dueInstantFromInput("2026-12-21", "12:00");
    expect(noon).toBe("2026-12-21T11:00:01.000Z");
    expect(hasDueTime(new Date(noon!))).toBe(true);
  });

  it("une saisie illisible est refusée", () => {
    expect(dueInstantFromInput("21/12/2026", "14:30")).toBeNull();
    expect(dueInstantFromInput("2026-12-21", "14h30")).toBeNull();
    expect(dueInstantFromInput("", "")).toBeNull();
  });

  it("les tâches posées par le pipeline ont toujours une heure, même à midi pile", () => {
    const noon = new Date("2026-12-21T11:00:00.000Z");
    expect(taskHasTime(noon, "Rendez-vous R1")).toBe(true);
    expect(taskHasTime(noon, "Rappel 2")).toBe(true);
    expect(taskHasTime(noon, "Rappeler")).toBe(false);
    expect(taskHasTime(noon, null)).toBe(false);
  });
});

describe("état d'une échéance", () => {
  it("sans heure : du jour jusqu'à minuit, en retard le lendemain", () => {
    expect(dueState(new Date("2026-12-21T11:00:00Z"), now)).toBe("today");
    expect(dueState(new Date("2026-12-20T11:00:00Z"), now)).toBe("overdue");
    expect(dueState(new Date("2026-12-22T11:00:00Z"), now)).toBe("upcoming");
  });

  it("avec heure : en retard dès que l'heure est passée", () => {
    expect(dueState(new Date("2026-12-21T13:30:00Z"), now, true)).toBe("overdue");
    expect(dueState(new Date("2026-12-21T15:30:00Z"), now, true)).toBe("today");
    expect(dueState(new Date("2026-12-22T08:00:00Z"), now, true)).toBe("upcoming");
  });

  it("le libellé dit l'heure quand elle est précisée", () => {
    expect(dueLabel(new Date("2026-12-21T15:30:00Z"), now, true)).toEqual({ text: "aujourd'hui à 16:30", tone: "warning" });
    expect(dueLabel(new Date("2026-12-21T13:30:00Z"), now, true)).toEqual({ text: "en retard depuis 14:30", tone: "danger" });
    expect(dueLabel(new Date("2026-12-22T08:00:00Z"), now, true)).toEqual({ text: "demain à 09:00", tone: "neutral" });
    expect(dueLabel(new Date("2026-12-20T08:00:00Z"), now, true)).toEqual({ text: "en retard depuis hier, 09:00", tone: "danger" });
    expect(dueLabel(new Date("2026-12-24T08:00:00Z"), now, true)).toEqual({ text: "24 déc. à 09:00", tone: "neutral" });
    // Sans heure : les libellés d'avant
    expect(dueLabel(new Date("2026-12-21T11:00:00Z"), now)).toEqual({ text: "aujourd'hui", tone: "warning" });
  });
});

describe("liste des tâches : groupes et périodes", () => {
  it("range chaque tâche dans son groupe", () => {
    expect(groupOf(task("2026-12-18"), now)).toBe("overdue");
    expect(groupOf(task("2026-12-21", "09:00"), now)).toBe("overdue");
    expect(groupOf(task("2026-12-21"), now)).toBe("today");
    expect(groupOf(task("2026-12-21", "17:00"), now)).toBe("today");
    expect(groupOf(task("2026-12-22"), now)).toBe("tomorrow");
    expect(groupOf(task("2026-12-27"), now)).toBe("week");
    expect(groupOf(task("2026-12-28"), now)).toBe("later");
    expect(groupOf({ dueAt: null, body: "Rappeler" }, now)).toBe("later");
    expect(taskState(task("2026-12-21", "09:00"), now)).toBe("overdue");
  });

  it("le dimanche, « cette semaine » s'arrête le soir même", () => {
    const sunday = new Date("2026-12-27T14:00:00Z");
    expect(groupOf(task("2026-12-28"), sunday)).toBe("tomorrow");
    expect(groupOf(task("2026-12-29"), sunday)).toBe("later");
  });

  it("groupe dans l'ordre des échéances, sans groupe vide", () => {
    const groups = groupTasks([task("2026-12-28"), task("2026-12-21", "17:00"), task("2026-12-18"), task("2026-12-21"), task("2026-12-10")], now);
    expect(groups.map((entry) => entry.group)).toEqual(["overdue", "today", "later"]);
    expect(groups[0]!.tasks.map((entry) => entry.dueAt!.slice(0, 10))).toEqual(["2026-12-10", "2026-12-18"]);
    // Aujourd'hui : la tâche sans heure (midi) avant celle de 17 h
    expect(groups[1]!.tasks.map((entry) => entry.dueAt!.slice(11, 16))).toEqual(["11:00", "16:00"]);
  });

  it("compte les périodes : aujourd'hui garde la tâche de ce matin déjà passée, la semaine va du lundi au dimanche", () => {
    const tasks = [task("2026-12-18"), task("2026-12-21", "09:00"), task("2026-12-21"), task("2026-12-22"), task("2026-12-27"), task("2026-12-28")];
    expect(countPeriods(tasks, now)).toEqual({ todo: 6, overdue: 2, today: 2, tomorrow: 1, week: 4 });
    expect(inPeriod(task("2026-12-20"), "week", now)).toBe(false);
    expect(inPeriod({ dueAt: null, body: "x" }, "today", now)).toBe(false);
    expect(inPeriod({ dueAt: null, body: "x" }, "todo", now)).toBe(true);
  });
});

describe("calendrier", () => {
  it("clés de jour : à Paris, et calcul de calendrier", () => {
    // 23 h 30 UTC le 20, c'est déjà le 21 à Paris
    expect(dayKey(new Date("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(weekdayIndex("2026-12-21")).toBe(0);
    expect(weekdayIndex("2026-12-27")).toBe(6);
  });

  it("mois de l'adresse, mois voisins et libellé", () => {
    expect(parseMonth("2027-02", now)).toBe("2027-02");
    expect(parseMonth("2027-13", now)).toBe("2026-12");
    expect(parseMonth(undefined, now)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-12")).toBe("décembre 2026");
  });

  it("grille du mois : semaines entières, du lundi au dimanche", () => {
    const december = monthGrid("2026-12");
    expect(december).toHaveLength(5);
    expect(december[0]![0]).toBe("2026-11-30");
    expect(december.at(-1)![6]).toBe("2027-01-03");
    expect(december.every((week) => week.length === 7 && weekdayIndex(week[0]!) === 0)).toBe(true);
    // Février 2027 commence un lundi et tient en quatre semaines ; mai 2027 en demande six
    expect(monthGrid("2027-02")).toHaveLength(4);
    expect(monthGrid("2027-05")).toHaveLength(6);
    expect(monthGrid("2027-05")[0]![0]).toBe("2027-04-26");
  });

  it("bornes de la grille : minuits de Paris", () => {
    expect(monthRange("2026-12")).toEqual({ from: new Date("2026-11-29T23:00:00.000Z"), to: new Date("2027-01-03T23:00:00.000Z") });
    // Avril 2027 : la grille commence le 29 mars, à l'heure d'été (changement d'heure la veille)
    expect(monthRange("2027-04").from).toEqual(new Date("2027-03-28T22:00:00.000Z"));
  });

  it("range les tâches par jour de Paris, dans l'ordre des heures", () => {
    const days = tasksByDay([task("2026-12-21", "17:00"), task("2026-12-21", "09:00"), task("2026-12-22"), { dueAt: null, body: "x" }, { dueAt: "2026-12-20T23:30:00.000Z", body: "minuit et demi" }]);
    expect([...days.keys()].sort()).toEqual(["2026-12-21", "2026-12-22"]);
    expect(days.get("2026-12-21")!.map((entry) => entry.dueAt)).toEqual(["2026-12-20T23:30:00.000Z", "2026-12-21T08:00:00.000Z", "2026-12-21T16:00:00.000Z"]);
  });
});
