import { BRAND, BRAND_INK, BRAND_PAPER, BRAND_VIOLET, markSvg } from "@/lib/brand";

/**
 * The branded HTML shell for outbound mail.
 *
 * Three constraints shape everything here, and all three are why this looks
 * like 2005 HTML rather than like the rest of the app:
 *
 * 1. **No external requests.** Gmail proxies images and Outlook blocks them by
 *    default, so the mark is an inline SVG data URI, not a hosted PNG. It is
 *    ~400 bytes — well under the point where Gmail clips a message at 102KB.
 * 2. **No CSS files, no classes.** Only inline styles survive the major
 *    clients, so there is no way to share tokens with globals.css; the values
 *    below are imported from lib/brand.ts instead of retyped.
 * 3. **Light ground, not dark.** The product is dark and the identity is built
 *    for it, but a dark-background email renders as a black rectangle with
 *    invisible text in any client that force-inverts. Mail is the one surface
 *    where the palette flips, so the accent has to work on paper too — which
 *    it does, at #7a5cf0 rather than the on-dark #9b87ff.
 *
 * Every message also keeps its plain-text body (see `sendEmail`), which is what
 * actually gets read in the Gmail app preview and by anyone with images off.
 */

/** Stencil violet, darkened for a light ground. #9b87ff on white is 2.1:1. */
const VIOLET_ON_PAPER = "#5f43cc";

const PAPER = "#f4f3f7";
const CARD = "#ffffff";
const INK = "#17161d";
const MUTED = "#5b5a67";
const LINE = "#e3e1ea";

/** URLs are the one thing in these bodies that must become clickable. */
const URL_PATTERN = /(https?:\/\/[^\s<]+)/g;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Turns a plain-text body into the HTML half of the same message.
 *
 * Deliberately dumb: blank lines become paragraph breaks, runs of spaces
 * collapse (the text bodies align labels with padding, which HTML would eat
 * anyway), and URLs become links. Anything richer would mean maintaining two
 * copies of every message, and the copy that would rot is the plain-text one —
 * the copy that more people read.
 */
export function textToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block
        .split("\n")
        .map((line) =>
          escapeHtml(line.replace(/[ \t]{2,}/g, " ").trim()).replace(
            URL_PATTERN,
            (url) => `<a href="${url}" style="color:${VIOLET_ON_PAPER};">${url}</a>`
          )
        )
        .filter(Boolean);

      if (!lines.length) return "";
      return `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:${INK};">${lines.join("<br>")}</p>`;
    })
    .filter(Boolean)
    .join("");
}

/** The mark, sized and coloured for the email header. */
function markImg(): string {
  const svg = markSvg({ size: 22, color: VIOLET_ON_PAPER });
  return `<img src="data:image/svg+xml,${encodeURIComponent(svg)}" width="22" height="22" alt="" style="display:block;">`;
}

/**
 * Wraps a message body in the shell.
 *
 * `preheader` is the grey line a client shows beside the subject in the inbox
 * list. Left unset it fills with whatever text comes first — for a magic-link
 * email that is the URL, which looks like spam. It is hidden in the body itself
 * by the zero-height trick, which is ugly and is the only thing that works.
 */
export function brandedEmailHtml({
  body,
  preheader,
}: {
  body: string;
  preheader?: string;
}): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:${PAPER};">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER};padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${CARD};border:1px solid ${LINE};border-radius:14px;">
<tr><td style="padding:26px 28px 4px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:8px;">${markImg()}</td>
<td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;letter-spacing:-0.02em;color:${INK};">${BRAND.name}</td>
</tr></table>
</td></tr>
<tr><td style="padding:22px 28px 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
${body}
</td></tr>
<tr><td style="padding:8px 28px 26px;">
<div style="border-top:1px solid ${LINE};padding-top:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:${MUTED};">
${BRAND.tagline} &nbsp;·&nbsp; ${BRAND.name}
</div>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

/** Re-exported so callers never reach for the on-dark values by accident. */
export const EMAIL_COLORS = {
  violet: VIOLET_ON_PAPER,
  ink: INK,
  paper: PAPER,
  /** The on-dark values, for reference — do not use these in mail. */
  onDark: { violet: BRAND_VIOLET, ink: BRAND_INK, paper: BRAND_PAPER },
} as const;
