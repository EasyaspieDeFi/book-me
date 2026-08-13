import { describe, expect, it } from "vitest";
import { parseHandle, suggestHandle, validateHandle } from "@/lib/handle";

describe("validateHandle", () => {
  it("accepts a normal handle and normalises it", () => {
    expect(validateHandle("  LucyInk ")).toEqual({ ok: true, slug: "lucyink" });
    expect(validateHandle("@lucyink")).toEqual({ ok: true, slug: "lucyink" });
  });

  it("allows dots, dashes and underscores inside", () => {
    expect(validateHandle("salon.mar")).toEqual({ ok: true, slug: "salon.mar" });
    expect(validateHandle("salon-mar")).toEqual({ ok: true, slug: "salon-mar" });
  });

  it("rejects reserved words that would let someone impersonate the product", () => {
    for (const reserved of ["login", "signup", "dashboard", "admin", "api", "book"]) {
      const result = validateHandle(reserved);
      expect(result.ok, `"${reserved}" should be reserved`).toBe(false);
    }
  });

  it("rejects lengths outside the allowed range", () => {
    expect(validateHandle("a").ok).toBe(false);
    expect(validateHandle("a".repeat(31)).ok).toBe(false);
    expect(validateHandle("a".repeat(30)).ok).toBe(true);
  });

  it("rejects a leading separator", () => {
    expect(validateHandle(".hidden").ok).toBe(false);
    expect(validateHandle("-lucy").ok).toBe(false);
  });

  it("rejects slashes and traversal", () => {
    expect(validateHandle("lucy/ink").ok).toBe(false);
    expect(validateHandle("../etc").ok).toBe(false);
  });

  it("rejects characters that would need escaping in a URL", () => {
    expect(validateHandle("lucy ink").ok).toBe(false);
    expect(validateHandle("lucy?x=1").ok).toBe(false);
    expect(validateHandle("lucy#frag").ok).toBe(false);
  });

  it("only accepts handles the public route can actually resolve", () => {
    // The invariant that matters: anything validateHandle approves must survive
    // a round trip through the /@slug parser, or signup creates a dead link.
    const candidates = ["lucyink", "salon.mar", "a1", "x_y-z.9", "a".repeat(30)];
    for (const candidate of candidates) {
      const validated = validateHandle(candidate);
      expect(validated.ok).toBe(true);
      if (validated.ok) expect(parseHandle(`@${validated.slug}`)).toBe(validated.slug);
    }
  });
});

describe("suggestHandle", () => {
  it("strips everything a handle cannot contain", () => {
    expect(suggestHandle("Lucy Ink")).toBe("lucyink");
    expect(suggestHandle("Salon Már!")).toBe("salonmr");
    expect(suggestHandle("  A&B Studio  ")).toBe("abstudio");
  });

  it("caps at the maximum length", () => {
    expect(suggestHandle("x".repeat(50))).toHaveLength(30);
  });

  it("produces something validateHandle accepts", () => {
    for (const name of ["Lucy Ink", "Salon Mar", "Ink & Bone Tattoo"]) {
      expect(validateHandle(suggestHandle(name)).ok).toBe(true);
    }
  });
});
