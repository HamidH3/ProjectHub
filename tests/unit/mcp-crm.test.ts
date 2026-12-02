import { describe, expect, it } from "vitest";
import { appendNote, cleanText, isUuid, likeText, matchOption, matchStage } from "@/lib/mcp/crm-words";
import { SEVERITIES, WEDGE_FITS } from "@/lib/crm/options";

describe("matching what Claude writes to the CRM's options", () => {
  it("ignores case, spaces and punctuation", () => {
    expect(matchOption("hardware bundled", WEDGE_FITS, "wedge fit")).toEqual({ value: "Hardware-Bundled" });
    expect(matchOption("HIGH", SEVERITIES, "severity")).toEqual({ value: "High" });
  });
  it("accepts a unique start or part", () => {
    expect(matchOption("core", WEDGE_FITS, "wedge fit")).toEqual({ value: "Core - Assess/Managed IT" });
    expect(matchOption("SOC", WEDGE_FITS, "wedge fit")).toEqual({ value: "Stretch - SOC/Protect" });
  });
  it("asks when it's ambiguous, and lists the options when it's wrong", () => {
    expect(matchOption("s", ["Software Solution", "Stretch - SOC/Protect"] as const, "wedge fit")).toEqual({ error: expect.stringMatching(/could be Software Solution or Stretch/) });
    expect(matchOption("purple", SEVERITIES, "severity")).toEqual({ error: expect.stringMatching(/isn't a severity\. Options: Critical, High, Medium, Low/) });
    expect(matchOption("", SEVERITIES, "severity")).toEqual({ error: expect.stringMatching(/Say which severity/) });
  });
  it("reads stages by name or by the tracker's number", () => {
    expect(matchStage("proposal")).toEqual({ value: "Proposal Sent" });
    expect(matchStage("4")).toEqual({ value: "Proposal Sent" });
    expect(matchStage("4. Proposal Sent")).toEqual({ value: "Proposal Sent" });
    expect(matchStage(6)).toEqual({ value: "Closed Won" });
    expect(matchStage("closed lost")).toEqual({ value: "Closed Lost" });
    expect(matchStage("closed")).toEqual({ error: expect.stringMatching(/Closed Won or Closed Lost/) });
    expect(matchStage("4. Negotiation")).toEqual({ value: "Negotiation" }); // number and name disagree: the name wins
  });
});

describe("other connector helpers", () => {
  it("tells ids from names", () => {
    expect(isUuid("0e0e0000-0000-4000-8000-0000000c0a01")).toBe(true);
    expect(isUuid("Kestrel Dental")).toBe(false);
  });
  it("adds dated lines to notes instead of replacing them", () => {
    expect(appendNote(null, "First", "2026-12-02")).toBe("2026-12-02: First");
    expect(appendNote("Old note", " Second ", "2026-12-03")).toBe("Old note\n2026-12-03: Second");
    expect(appendNote("x".repeat(30), "new", "2026-12-03", 20)).toHaveLength(20);
  });
  it("cleans text and caps its length", () => {
    expect(cleanText("  hi\r\nthere ", 100)).toBe("hi\nthere");
    expect(cleanText("   ", 100)).toBeNull();
    expect(cleanText(5, 100)).toBeNull();
    expect(cleanText("abcdef", 3)).toBe("abc");
  });
  it("searches for % and _ literally", () => {
    expect(likeText("50%_off")).toBe("%50\\%\\_off%");
  });
});
