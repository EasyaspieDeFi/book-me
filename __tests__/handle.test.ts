import { describe, expect, it } from "vitest";
import { handlePath, parseHandle } from "@/lib/handle";

describe("parseHandle", () => {
  it("accepts a normal handle and strips the @", () => {
    expect(parseHandle("@lucyink")).toBe("lucyink");
  });

  it("lowercases, so /@LucyInk and /@lucyink are the same page", () => {
    expect(parseHandle("@LucyInk")).toBe("lucyink");
  });

  it("decodes a percent-encoded @", () => {
    expect(parseHandle("%40lucyink")).toBe("lucyink");
  });

  it("allows dots, dashes and underscores inside the handle", () => {
    expect(parseHandle("@salon.mar")).toBe("salon.mar");
    expect(parseHandle("@salon-mar")).toBe("salon-mar");
    expect(parseHandle("@salon_mar")).toBe("salon_mar");
  });

  it("rejects a segment with no @, so real routes never resolve as handles", () => {
    expect(parseHandle("dashboard")).toBeNull();
    expect(parseHandle("login")).toBeNull();
  });

  it("rejects handles that are too short or too long", () => {
    expect(parseHandle("@a")).toBeNull();
    expect(parseHandle(`@${"a".repeat(31)}`)).toBeNull();
    expect(parseHandle(`@${"a".repeat(30)}`)).toBe("a".repeat(30));
  });

  it("rejects a leading separator", () => {
    expect(parseHandle("@.hidden")).toBeNull();
    expect(parseHandle("@-lucy")).toBeNull();
  });

  it("rejects path traversal and slashes", () => {
    expect(parseHandle("@../etc/passwd")).toBeNull();
    expect(parseHandle("@lucy/ink")).toBeNull();
  });

  it("round-trips with handlePath", () => {
    expect(parseHandle(handlePath("lucyink").slice(1))).toBe("lucyink");
  });
});
