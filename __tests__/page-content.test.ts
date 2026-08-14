import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTENT,
  blankSection,
  moveSection,
  normalizeContent,
  parseContent,
  removeSection,
  resolveLinkUrl,
  serializeContent,
  updateSection,
  type Section,
} from "@/lib/page/content";

/**
 * contentJson is read on every public page view and written by a browser. Both
 * ends of that are asserted here: a page must survive whatever is already in
 * the column, and nothing a client sends may become something the renderer
 * treats as a link.
 */

const section = (over: Partial<Section> & { id: string; type: Section["type"] }) =>
  ({ enabled: true, title: null, ...over }) as Section;

describe("parseContent", () => {
  it("gives a page written before any of this existed its original layout", () => {
    expect(parseContent(null).sections.map((s) => s.type)).toEqual(["portfolio", "services"]);
    expect(parseContent(undefined).theme).toEqual(DEFAULT_CONTENT.theme);
    expect(parseContent({}).header.layout).toBe("cover");
  });

  it("drops one bad block instead of losing the page", () => {
    const content = parseContent({
      sections: [
        { id: "a", type: "text", enabled: true, body: "hello" },
        { id: "b", type: "not-a-real-block" },
        { id: "c", type: "divider", style: "dots" },
      ],
    });

    expect(content.sections.map((s) => s.type)).toContain("text");
    expect(content.sections.map((s) => s.type)).toContain("divider");
    expect(content.sections.map((s) => s.type)).not.toContain("not-a-real-block");
  });

  it("keeps stored order rather than imposing one", () => {
    const content = parseContent({
      sections: [
        { id: "services", type: "services" },
        { id: "a", type: "divider", style: "line" },
        { id: "portfolio", type: "portfolio" },
      ],
    });
    expect(content.sections.map((s) => s.id)).toEqual(["services", "a", "portfolio"]);
  });
});

describe("normalizeContent", () => {
  it("re-adds the live blocks if they went missing", () => {
    const content = normalizeContent({
      ...DEFAULT_CONTENT,
      sections: [section({ id: "a", type: "divider", style: "line" } as Partial<Section> & {
        id: string;
        type: Section["type"];
      })],
    });
    expect(content.sections.map((s) => s.type)).toEqual(["divider", "portfolio", "services"]);
  });

  it("keeps only the first of a duplicated live block", () => {
    const content = normalizeContent({
      ...DEFAULT_CONTENT,
      sections: [
        section({ id: "s1", type: "services" }),
        section({ id: "s2", type: "services" }),
        section({ id: "p", type: "portfolio" }),
      ],
    });
    expect(content.sections.filter((s) => s.type === "services")).toHaveLength(1);
    expect(content.sections[0].id).toBe("s1");
  });

  it("makes duplicate ids unique, so React keys and edits stay addressable", () => {
    const content = normalizeContent({
      ...DEFAULT_CONTENT,
      sections: [
        section({ id: "dup", type: "divider", style: "line" } as never),
        section({ id: "dup", type: "divider", style: "dots" } as never),
      ],
    });
    const ids = content.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("editing", () => {
  const sections: Section[] = [
    section({ id: "a", type: "divider", style: "line" } as never),
    section({ id: "b", type: "text", body: "x" } as never),
    section({ id: "portfolio", type: "portfolio" }),
  ];

  it("moves a block and leaves the array it was given alone", () => {
    const moved = moveSection(sections, "b", -1);
    expect(moved.map((s) => s.id)).toEqual(["b", "a", "portfolio"]);
    expect(sections.map((s) => s.id)).toEqual(["a", "b", "portfolio"]);
  });

  it("refuses to move past either end", () => {
    expect(moveSection(sections, "a", -1)).toBe(sections);
    expect(moveSection(sections, "portfolio", 1)).toBe(sections);
    expect(moveSection(sections, "nope", 1)).toBe(sections);
  });

  it("hides a live block but will not delete it", () => {
    expect(removeSection(sections, "portfolio")).toBe(sections);
    expect(removeSection(sections, "a").map((s) => s.id)).toEqual(["b", "portfolio"]);

    const hidden = updateSection(sections, "portfolio", { enabled: false });
    expect(hidden.find((s) => s.id === "portfolio")?.enabled).toBe(false);
  });

  it("hands out ids that do not collide", () => {
    const ids = new Set(Array.from({ length: 50 }, () => blankSection("text").id));
    expect(ids.size).toBe(50);
  });
});

describe("serializeContent", () => {
  it("rejects a section that would not render", () => {
    expect(() =>
      serializeContent({
        ...DEFAULT_CONTENT,
        sections: [{ id: "x", type: "text", enabled: true, title: null, body: 42 } as never],
      })
    ).toThrow();
  });

  it("drops a row the artist started but hasn't filled in", () => {
    // Tapping "Add a link" makes an empty row. Autosave runs while they are
    // still typing into it, so this must neither throw nor persist the blank.
    const content = serializeContent({
      ...DEFAULT_CONTENT,
      sections: [
        {
          id: "l",
          type: "links",
          enabled: true,
          title: "Links",
          items: [
            { label: "TikTok", url: "@lucy", emoji: null },
            { label: "", url: "", emoji: null },
            { label: "Half typed", url: "", emoji: null },
          ],
        },
        {
          id: "f",
          type: "faq",
          enabled: true,
          title: "FAQ",
          items: [
            { q: "Do you take walk-ins?", a: "" },
            { q: "", a: "" },
          ],
        },
        ...DEFAULT_CONTENT.sections,
      ],
    });

    const links = content.sections.find((s) => s.type === "links");
    const faq = content.sections.find((s) => s.type === "faq");
    expect(links?.type === "links" && links.items).toHaveLength(1);
    expect(faq?.type === "faq" && faq.items).toHaveLength(1);
  });

  it("round-trips what the editor produces", () => {
    const content = serializeContent({
      ...DEFAULT_CONTENT,
      sections: [...DEFAULT_CONTENT.sections, blankSection("links")],
    });
    expect(parseContent(content).sections.map((s) => s.type)).toEqual([
      "portfolio",
      "services",
      "links",
    ]);
  });
});

describe("resolveLinkUrl", () => {
  it("understands the four things artists actually type", () => {
    expect(resolveLinkUrl("@lucy.ink")).toBe("https://instagram.com/lucy.ink");
    expect(resolveLinkUrl("lucyink.com/aftercare")).toBe("https://lucyink.com/aftercare");
    expect(resolveLinkUrl("hi@lucyink.com")).toBe("mailto:hi@lucyink.com");
    expect(resolveLinkUrl("(503) 555-0134")).toBe("tel:5035550134");
  });

  it("leaves a real URL alone", () => {
    expect(resolveLinkUrl("https://tiktok.com/@lucy")).toBe("https://tiktok.com/@lucy");
  });

  it("refuses a scheme that would run code in a visitor's browser", () => {
    // An artist-controlled href is rendered on a page other people open; a
    // javascript: or data: URL here is stored XSS with a distribution channel.
    expect(resolveLinkUrl("javascript:alert(1)")).toBeNull();
    expect(resolveLinkUrl("JavaScript:alert(1)")).toBeNull();
    expect(resolveLinkUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(resolveLinkUrl("vbscript:msgbox(1)")).toBeNull();
  });

  it("treats empty input as no link", () => {
    expect(resolveLinkUrl("   ")).toBeNull();
  });
});

describe("price list", () => {
  it("keeps categories, prices and the closing note through a round trip", () => {
    const content = parseContent({
      sections: [
        {
          id: "p1",
          type: "pricelist",
          title: "Price list",
          rows: [
            { kind: "heading", label: "Colour", price: "" },
            { kind: "item", label: "Balayage", price: "$405" },
            { kind: "item", label: "Extra length", price: "+$25" },
          ],
          footnote: "Confirmed at consultation.",
        },
      ],
    });

    const block = content.sections.find((s) => s.type === "pricelist");
    expect(block).toMatchObject({
      rows: [
        { kind: "heading", label: "Colour" },
        { kind: "item", label: "Balayage", price: "$405" },
        { kind: "item", label: "Extra length", price: "+$25" },
      ],
      footnote: "Confirmed at consultation.",
    });
  });

  it("drops a row the artist started but never labelled", () => {
    // Tapping "Add a price" makes an empty row; it is a normal editor state on
    // the way to an autosave, and it must not reach the page as a stray "$85".
    const content = {
      ...DEFAULT_CONTENT,
      sections: [
        section({
          id: "p1",
          type: "pricelist",
          rows: [
            { kind: "item", label: "Cut", price: "$70" },
            { kind: "item", label: "   ", price: "$85" },
          ],
          footnote: "",
        }),
      ],
    };

    const block = serializeContent(content).sections.find((s) => s.type === "pricelist");
    expect(block).toMatchObject({ rows: [{ label: "Cut", price: "$70" }] });
  });
});

describe("image block", () => {
  it("defaults to a wide, edge-to-edge photo", () => {
    expect(blankSection("image")).toMatchObject({
      type: "image",
      url: null,
      aspect: "wide",
      fullBleed: true,
      band: "none",
    });
  });

  it("refuses a src that would run code in a visitor's browser", () => {
    // Same reasoning as resolveLinkUrl: this value is interpolated into the
    // page other people open. A block that fails to parse is dropped whole.
    const content = parseContent({
      sections: [
        { id: "i1", type: "image", url: "javascript:alert(1)" },
        { id: "i2", type: "image", url: "https://cdn.example.com/a.jpg" },
      ],
    });
    const urls = content.sections
      .filter((s) => s.type === "image")
      .map((s) => (s as { url: string | null }).url);
    expect(urls).toEqual(["https://cdn.example.com/a.jpg"]);
  });
});

describe("bands", () => {
  it("leaves every stored block on the flat ground it was designed against", () => {
    const content = parseContent({
      sections: [{ id: "t1", type: "text", title: "About", body: "hi" }],
    });
    expect(content.sections.every((s) => s.band === "none")).toBe(true);
  });

  it("keeps a band an artist chose", () => {
    const content = parseContent({
      sections: [{ id: "t1", type: "text", band: "invert", body: "hi" }],
    });
    expect(content.sections.find((s) => s.id === "t1")?.band).toBe("invert");
  });
});

describe("header wordmark", () => {
  it("accepts an uploaded logo and its size", () => {
    const header = parseContent({ header: { logoUrl: "/media/x/y-logo.png", logoScale: 80 } }).header;
    expect(header.logoUrl).toBe("/media/x/y-logo.png");
    expect(header.logoScale).toBe(80);
  });

  it("falls back rather than carrying a dangerous logo src onto the page", () => {
    expect(parseContent({ header: { logoUrl: "javascript:alert(1)" } }).header.logoUrl).toBeNull();
  });
});
