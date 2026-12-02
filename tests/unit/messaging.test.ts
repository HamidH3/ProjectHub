import { describe, expect, it } from "vitest";
import { fileSize, latest, matches, mentionQuery, mentionedIn, mergeById, preview, sameGroup, splitText } from "@/lib/chat-text";
import { dayGroup, notificationAction, notificationHref, notificationSentence } from "@/lib/notification-links";
import { isPicture, safeType } from "@/lib/e2ee/messenger";

const P = "b0000000-0000-4000-8000-0000000000a0";
const T = "c0000000-0000-4000-8000-0000000000a1";
const C = "d0000000-0000-4000-8000-0000000000c1";
const M = "e0000000-0000-4000-8000-0000000000e1";
const carol = { id: "u1", name: "Carol Lee" };
const caz = { id: "u2", name: "Carol" };

describe("message text", () => {
  it("picks out links (http and https only) and trims trailing punctuation", () => {
    const parts = splitText("See https://example.com/a?b=1. Or javascript:alert(1) or http://x.io!", []);
    expect(parts.filter((p) => p.kind === "link").map((p) => p.href)).toEqual(["https://example.com/a?b=1", "http://x.io"]);
    expect(parts.map((p) => p.text).join("")).toBe("See https://example.com/a?b=1. Or javascript:alert(1) or http://x.io!");
  });

  it("picks out @mentions, preferring the longest matching name", () => {
    const parts = splitText("Hi @Carol Lee and @Carol!", [caz, carol]);
    expect(parts.filter((p) => p.kind === "mention")).toEqual([
      { kind: "mention", text: "@Carol Lee", userId: "u1" },
      { kind: "mention", text: "@Carol", userId: "u2" },
    ]);
  });

  it("knows who is mentioned", () => {
    expect(mentionedIn("thanks @Carol Lee", [carol, { id: "u3", name: "Sam" }])).toEqual(["u1"]);
    expect(mentionedIn("no mentions", [carol])).toEqual([]);
  });

  it("finds the @word being typed", () => {
    expect(mentionQuery("hello @Car")).toBe("Car");
    expect(mentionQuery("@")).toBe("");
    expect(mentionQuery("email me at a@b")).toBeNull();
    expect(mentionQuery("@Carol Lee done")).toBeNull();
  });

  it("formats sizes and previews", () => {
    expect(fileSize(500)).toBe("500 B");
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(3.5 * 1024 * 1024)).toBe("3.5 MB");
    expect(preview("first line\nsecond")).toBe("first line");
    expect(preview("x".repeat(100), 10)).toBe("xxxxxxxxx…");
  });

  it("groups messages from the same person within 5 minutes", () => {
    expect(sameGroup({ senderId: "a", createdAt: "2026-11-30T10:00:00Z" }, { senderId: "a", createdAt: "2026-11-30T10:04:00Z" })).toBe(true);
    expect(sameGroup({ senderId: "a", createdAt: "2026-11-30T10:00:00Z" }, { senderId: "a", createdAt: "2026-11-30T10:06:00Z" })).toBe(false);
    expect(sameGroup({ senderId: "a", createdAt: "2026-11-30T10:00:00Z" }, { senderId: "b", createdAt: "2026-11-30T10:01:00Z" })).toBe(false);
  });

  it("searches ignoring case and accents", () => {
    expect(matches("Café menu", "CAFE")).toBe(true);
    expect(matches("hello", "  ")).toBe(false);
  });

  it("merges updates by id, newest version winning, in time order", () => {
    const a = { id: "a", createdAt: "2026-11-30T10:00:00.1+00:00", updatedAt: "2026-11-30T10:00:00.1+00:00", v: 1 };
    const b = { id: "b", createdAt: "2026-11-30T10:01:00+00:00", updatedAt: "2026-11-30T10:01:00+00:00", v: 1 };
    const list = mergeById([], [b, a]);
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
    const edited = { ...a, updatedAt: "2026-11-30T10:05:00+00:00", v: 2 };
    expect(mergeById(list, [edited])[0].v).toBe(2);
    expect(mergeById(mergeById(list, [edited]), [a])[0].v).toBe(2); // an older copy doesn't undo the edit
    expect(mergeById(list, [])).toBe(list);
  });

  it("finds the latest server time", () => {
    expect(latest(["2026-11-30T10:00:00.5+00:00", "2026-11-30T10:00:00.25+00:00"], "1970-01-01T00:00:00Z")).toBe("2026-11-30T10:00:00.5+00:00");
    expect(latest([], "x")).toBe("x");
  });
});

describe("files", () => {
  it("only shows safe types inline; everything else downloads", () => {
    expect(safeType("image/png")).toBe("image/png");
    expect(safeType("text/html")).toBe("application/octet-stream");
    expect(safeType("image/svg+xml")).toBe("application/octet-stream");
    expect(isPicture("image/jpeg")).toBe(true);
    expect(isPicture("image/svg+xml")).toBe(false);
  });
});

describe("notifications", () => {
  it("link a to-do to its project's Tasks page, opened", () => {
    expect(notificationHref({ kind: "task_assigned", project_id: P, task_id: T, conversation_id: null, message_id: null })).toBe(`/projects/${P}/tasks?task=${T}`);
    expect(notificationHref({ kind: "task_done", project_id: P, task_id: null, conversation_id: null, message_id: null })).toBe(`/projects/${P}/tasks`);
  });

  it("link a mention to the message in its chat", () => {
    expect(notificationHref({ kind: "mention", project_id: null, task_id: null, conversation_id: C, message_id: M })).toBe(`/messages?chat=${C}&message=${M}`);
    expect(notificationHref({ kind: "added_to_chat", project_id: null, task_id: null, conversation_id: C, message_id: null })).toBe(`/messages?chat=${C}`);
  });

  it("never build a link from something that isn't an id", () => {
    expect(notificationHref({ kind: "task_assigned", project_id: "../../admin", task_id: T, conversation_id: null, message_id: null })).toBe("/notifications");
    expect(notificationHref({ kind: "mention", project_id: null, task_id: null, conversation_id: "x?y", message_id: null })).toBe("/messages");
  });

  it("say what happened", () => {
    expect(notificationAction("task_assigned", "Sam")).toBe("Sam gave you a to-do");
    expect(notificationAction("task_done", null)).toBe("Someone finished a to-do");
    expect(notificationAction("task_started", "Sam")).toBe("Sam started a to-do");
    expect(notificationAction("task_blocked", "Sam")).toBe("Sam marked a to-do as blocked");
    expect(notificationAction("task_reopened", "Sam")).toBe("Sam reopened a to-do");
    for (const kind of ["task_started", "task_blocked", "task_reopened"]) {
      expect(notificationHref({ kind, project_id: P, task_id: P, conversation_id: null, message_id: null })).toBe(`/projects/${P}/tasks?task=${P}`);
    }
    expect(notificationSentence({ kind: "mention", title: "Launch team" }, "Sam")).toBe("Sam mentioned you in Launch team");
    expect(notificationSentence({ kind: "task_assigned", title: "Call Zeiss" }, "Sam")).toBe("Sam gave you a to-do: Call Zeiss");
    expect(notificationSentence({ kind: "added_to_chat", title: "Chatoo Opticians" }, "Sam")).toBe("Sam added you to Chatoo Opticians");
  });

  it("group by day in your time zone", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(dayGroup("2026-11-30T08:00:00Z", now, "Europe/London")).toBe("Today");
    expect(dayGroup("2026-11-29T08:00:00Z", now, "Europe/London")).toBe("Yesterday");
    expect(dayGroup("2026-11-20T08:00:00Z", now, "Europe/London")).toBe("Friday 20 November");
  });
});
