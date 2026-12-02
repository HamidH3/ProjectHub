// The Tasks tab's day groups, the order of to-dos, and the checks on names and times.
import { describe, expect, it } from "vitest";
import {
  assignableFor,
  checkMeeting,
  checkTaskTitle,
  compareTasks,
  groupUpcoming,
  boardColumns,
  dueLabel,
  filterTasks,
  statusChange,
  STATUS_LABEL,
  initials,
  personName,
  type Task,
  type Team,
} from "@/lib/schedule";

const today = "2026-11-12";
let i = 0;
const task = (title: string, extra: Partial<Task> = {}): Task => ({
  id: title, project_id: "p", title, description: null, scheduled_date: today, due_time: null, priority: null,
  status: extra.completed_at ? "done" : "open", completed_at: null, position: "a0", assignee_id: null, assignee_ids: [], created_by: null,
  created_at: `2026-11-01T00:00:${String(i++).padStart(2, "0")}Z`, ...extra,
});

describe("groupUpcoming", () => {
  const tasks = [
    task("late", { scheduled_date: "2026-11-10" }),
    task("today"),
    task("tomorrow", { scheduled_date: "2026-11-13" }),
    task("next week", { scheduled_date: "2026-11-25" }),
    task("someday", { scheduled_date: null }),
    task("done", { completed_at: "2026-11-12T09:00:00Z" }),
  ];
  const groups = groupUpcoming(tasks, today);
  const titles = (key: string) => groups.find((g) => g.key === key)?.tasks.map((t) => t.title);

  it("puts each to-do in the right group", () => {
    expect(titles("overdue")).toEqual(["late"]);
    expect(titles(today)).toEqual(["today"]);
    expect(titles("2026-11-13")).toEqual(["tomorrow"]);
    expect(titles("later")).toEqual(["next week"]);
    expect(titles("undated")).toEqual(["someday"]);
  });

  it("always shows the next seven days, and leaves finished to-dos out", () => {
    expect(groups.filter((g) => g.kind === "day")).toHaveLength(7);
    expect(groups.flatMap((g) => g.tasks).some((t) => t.title === "done")).toBe(false);
  });

  it("hides Overdue, Later and No day when they're empty", () => {
    const keys = groupUpcoming([task("only today")], today).map((g) => g.key);
    expect(keys).not.toContain("overdue");
    expect(keys).not.toContain("later");
    expect(keys).not.toContain("undated");
  });
});

describe("compareTasks", () => {
  it("puts timed to-dos first, then by priority, then oldest first", () => {
    const list = [
      task("plain"),
      task("low", { priority: "low" }),
      task("at 3pm", { due_time: "15:00:00" }),
      task("high", { priority: "high" }),
      task("at 9am", { due_time: "09:00:00" }),
    ].sort(compareTasks);
    expect(list.map((t) => t.title)).toEqual(["at 9am", "at 3pm", "high", "low", "plain"]);
  });
});

describe("checks", () => {
  it("needs a to-do name of a sensible length", () => {
    expect(checkTaskTitle("   ")).toBeTruthy();
    expect(checkTaskTitle("x".repeat(301))).toBeTruthy();
    expect(checkTaskTitle("Send the proposal")).toBeNull();
  });

  it("needs meetings to end after they start", () => {
    expect(checkMeeting({ title: "Call", start_time: "15:00", end_time: "14:00" })).toBeTruthy();
    expect(checkMeeting({ title: "Call", start_time: null, end_time: "14:00" })).toBeTruthy();
    expect(checkMeeting({ title: "", start_time: null, end_time: null })).toBeTruthy();
    expect(checkMeeting({ title: "Call", start_time: "14:00", end_time: "15:00" })).toBeNull();
    expect(checkMeeting({ title: "All-day thing", start_time: null, end_time: null })).toBeNull();
  });
});

describe("assigning to-dos", () => {
  const team: Team = {
    people: [
      { id: "me", name: "Alex M", isAdmin: true },
      { id: "zara", name: "Zara", isAdmin: false },
      { id: "amy", name: "Amy Lee", isAdmin: false },
      { id: "boss", name: "Bea", isAdmin: true },
      { id: "out", name: "Not On It", isAdmin: false },
    ],
    access: { p: ["zara", "amy"], other: ["out"] },
  };

  it("offers you first, then the project's people and admins by name", () => {
    expect(assignableFor(team, "p", "me").map((p) => p.id)).toEqual(["me", "amy", "boss", "zara"]);
  });

  it("never offers someone who isn't on the project", () => {
    expect(assignableFor(team, "p", "zara").map((p) => p.id)).not.toContain("out");
    expect(assignableFor(team, "p", "zara")[0].id).toBe("zara");
  });

  it("makes initials and a readable name", () => {
    expect(initials("Alex Morgan")).toBe("AM");
    expect(initials("sanna")).toBe("SA");
    expect(initials("  ")).toBe("?");
    expect(personName({ full_name: null, username: "test1" })).toBe("test1");
    expect(personName({ full_name: " ", username: null })).toBe("Invited person");
  });
});

describe("the Tasks board", () => {
  const T = "2026-11-30"; // a Monday
  const tasks = [
    task("Open, due today", { scheduled_date: T, priority: "low" }),
    task("Open, due Friday", { scheduled_date: "2026-12-04" }),
    task("Open, overdue", { scheduled_date: "2026-11-27", assignee_id: "me", assignee_ids: ["me"] }),
    task("Open, no date", { scheduled_date: null }),
    task("In progress, later", { status: "in_progress", scheduled_date: "2026-12-20", assignee_id: "sam", assignee_ids: ["sam", "me"] }),
    task("Blocked", { status: "blocked", scheduled_date: null, description: "waiting on the MoU" }),
    task("Done yesterday", { status: "done", completed_at: "2026-11-29T10:00:00Z", scheduled_date: "2026-11-27" }),
    task("Done today", { status: "done", completed_at: "2026-11-30T09:00:00Z" }),
    // Ticked off somewhere that only set completed_at: still counts as done.
    task("Ticked off", { status: "open", completed_at: "2026-11-30T08:00:00Z" }),
  ];
  const names = (list: Task[]) => list.map((t) => t.title);
  const f = (filter: Parameters<typeof filterTasks>[1]["filter"], who = "", query = "") =>
    names(filterTasks(tasks, { filter, who, query, today: T }));

  it("puts each to-do in its status column, soonest due first, overdue on top", () => {
    const cols = boardColumns(tasks);
    expect(cols.map((c) => c.label)).toEqual(["Open", "In progress", "Blocked", "Done"]);
    expect(names(cols[0].tasks)).toEqual(["Open, overdue", "Open, due today", "Open, due Friday", "Open, no date"]);
    expect(names(cols[1].tasks)).toEqual(["In progress, later"]);
    expect(names(cols[2].tasks)).toEqual(["Blocked"]);
    expect(names(cols[3].tasks)).toEqual(["Done today", "Ticked off", "Done yesterday"]);
  });
  it("filters like the chips say", () => {
    expect(f("open")).toHaveLength(6);
    expect(f("done")).toEqual(["Done yesterday", "Done today", "Ticked off"]);
    expect(f("today")).toEqual(["Open, due today"]);
    expect(f("week")).toEqual(["Open, due today", "Open, due Friday"]);
    expect(f("overdue")).toEqual(["Open, overdue"]); // the done one isn't overdue
    expect(f("all")).toHaveLength(tasks.length);
  });
  it("filters by who it's for and by words", () => {
    expect(f("all", "me")).toEqual(["Open, overdue", "In progress, later"]); // shared with Sam counts too
    expect(f("all", "sam")).toEqual(["In progress, later"]);
    expect(f("open", "none")).toEqual(["Open, due today", "Open, due Friday", "Open, no date", "Blocked"]);
    expect(f("all", "", "  MOU  ")).toEqual(["Blocked"]);
    expect(f("all", "", "open friday")).toEqual(["Open, due Friday"]);
  });
  it("says when each is due", () => {
    const label = (title: string) => dueLabel(tasks.find((t) => t.title === title)!, T, "Europe/London").text;
    expect(label("Open, due today")).toBe("Due today");
    expect(label("Open, due Friday")).toBe("Due Friday");
    expect(label("Open, overdue")).toBe("Overdue · 27 Nov");
    expect(label("Open, no date")).toBe("No due date");
    expect(label("In progress, later")).toBe("Due Sun 20 Dec");
    expect(label("Done today")).toBe("Done today");
    expect(label("Done yesterday")).toBe("Done yesterday");
    expect(dueLabel(task("x", { status: "done", completed_at: "2026-11-27T12:00:00Z" }), T, "UTC").text).toBe("Done 3d ago");
  });
  it("moving to Done ticks it off; anything else un-ticks it", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(statusChange("done", now)).toEqual({ status: "done", completed_at: "2026-11-30T12:00:00.000Z" });
    expect(statusChange("blocked", now)).toEqual({ status: "blocked", completed_at: null });
    expect(STATUS_LABEL.in_progress).toBe("In progress");
  });
});

describe("who a to-do is for, in words", async () => {
  const { assigneeWords } = await import("@/lib/schedule");
  const names: Record<string, string> = { sam: "Sam", pri: "Priya", jo: "Jo", al: "Al" };
  const w = (ids: string[], max?: number) => assigneeWords(ids, "me", (id) => names[id], max);
  it("names one, two or three people, you first", () => {
    expect(w([])).toBe("");
    expect(w(["me"])).toBe("you");
    expect(w(["sam"])).toBe("Sam");
    expect(w(["sam", "me"])).toBe("you and Sam");
    expect(w(["sam", "pri", "me"])).toBe("you, Sam and Priya");
  });
  it("sums up longer lists", () => {
    expect(w(["sam", "pri", "jo", "al"])).toBe("Sam, Priya and 2 others");
    expect(w(["sam", "pri", "jo", "al"], 99)).toBe("Sam, Priya, Jo and Al");
    expect(w(["gone"])).toBe("someone");
  });
});
