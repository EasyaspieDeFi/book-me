import { describe, expect, it } from "vitest";
import { brandedEmailHtml, textToHtml } from "@/lib/email/brand";

/**
 * The HTML half of every message is generated from the text half, and the text
 * half contains names typed by strangers — a client's name and a shop's name
 * both land in the artist's booking notification. That makes this conversion an
 * escaping boundary, not a formatting nicety.
 */
describe("textToHtml", () => {
  it("escapes markup from names typed by clients", () => {
    const html = textToHtml('Zoë <script>alert(1)</script> (z@example.com)');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("does not turn an escaped quote into an attribute break", () => {
    expect(textToHtml('He said "book me"')).toContain("&quot;book me&quot;");
  });

  it("links bare URLs, which is the whole point of every one of these emails", () => {
    const html = textToHtml("Tap to sign in:\n\nhttps://book.me/login/verify?token=abc");
    expect(html).toContain('href="https://book.me/login/verify?token=abc"');
  });

  it("keeps a blank line as a paragraph break and a single newline as a line break", () => {
    const html = textToHtml("Service: Flash\nWhen: Friday\n\nSee you then");
    expect(html.match(/<p /g)).toHaveLength(2);
    expect(html).toContain("<br>");
  });

  it("collapses the padding the text bodies use to align labels", () => {
    // "When:    Friday" is aligned with spaces in the plain-text body; HTML
    // would swallow them anyway, so they are collapsed rather than left to
    // render inconsistently across clients.
    expect(textToHtml("When:    Friday")).toContain("When: Friday");
  });
});

describe("brandedEmailHtml", () => {
  it("hides the preheader from the body while leaving it in the source", () => {
    const html = brandedEmailHtml({ body: "<p>hi</p>", preheader: "Expires in 15 minutes." });
    expect(html).toContain("Expires in 15 minutes.");
    expect(html).toMatch(/display:none[^"]*">Expires in 15 minutes\./);
  });

  it("escapes the preheader too", () => {
    const html = brandedEmailHtml({ body: "<p>hi</p>", preheader: '"><b>x' });
    expect(html).not.toContain('"><b>x');
  });

  it("carries no external requests — mail clients block them", () => {
    const html = brandedEmailHtml({ body: textToHtml("Tap to sign in:\n\nhttps://book.me/x") });
    const sources = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((src) => src.startsWith("data:"))).toBe(true);
  });
});
