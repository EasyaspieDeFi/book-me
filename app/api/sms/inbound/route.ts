import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { toE164 } from "@/lib/sms/send";
import { classifyInbound, helpReply, validateTwilioSignature } from "@/lib/sms/inbound";
import { sendClientReplyEmail } from "@/lib/email/booking";

/**
 * Twilio's inbound-message webhook.
 *
 * Clients reply to reminders — "can I move to 3pm?" — and with one shared
 * sending number those replies arrive here rather than at the artist. This
 * route classifies them and forwards the real ones on.
 *
 * Public endpoint, so the signature check is the whole security story: without
 * it anyone could POST a fabricated "reply" and have us email an artist
 * arbitrary text while impersonating their client.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Empty TwiML: acknowledged, no automatic response sent back to the client. */
function twiml(message?: string): Response {
  const body = message
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${message.replace(/[<>&]/g, "")}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`;
  return new Response(body, { headers: { "content-type": "text/xml" } });
}

export async function POST(req: Request): Promise<Response> {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!authToken) {
    // Signing is done with the Auth Token even when sending uses an API Key,
    // so without it there is no way to tell a real Twilio request from a
    // forged one. Refuse rather than trust.
    console.error("[sms] inbound refused — TWILIO_AUTH_TOKEN is not set");
    return new Response("Not configured", { status: 503 });
  }

  const raw = await req.text();
  const params = Object.fromEntries(new URLSearchParams(raw));

  // Reconstructed from configuration, never from the Host header — that header
  // is attacker-controlled, and it is an input to the signature.
  const url = `${(process.env.APP_URL ?? "").replace(/\/+$/, "")}/api/sms/inbound`;
  const signature = (await headers()).get("x-twilio-signature");

  if (!validateTwilioSignature({ url, params, signature, authToken })) {
    console.error("[sms] inbound rejected — bad signature");
    return new Response("Invalid signature", { status: 403 });
  }

  const from = toE164(params.From ?? "");
  const body = (params.Body ?? "").trim();
  if (!from) return twiml();

  const kind = classifyInbound(body);

  if (kind === "STOP") {
    // Twilio already blocks this number at the carrier level. Recording it
    // means we stop *attempting* sends — a blocked send is still billed — and
    // gives us something to show if the opt-out is ever disputed.
    await prisma.smsOptOut.upsert({
      where: { phone: from },
      create: { phone: from, keyword: body.slice(0, 20) },
      update: { keyword: body.slice(0, 20) },
    });
    // No reply body: Twilio sends the carrier-mandated confirmation itself, and
    // a second message would be one too many.
    return twiml();
  }

  if (kind === "HELP") return twiml(helpReply());

  // A real reply. Match it to the most recent booking from that number so the
  // artist gets context rather than a bare message.
  //
  // Phone numbers are stored as the client typed them — "(555) 123-4567" — so
  // an exact SQL match against "+15551234567" would miss. The recent window is
  // pulled and normalised in JS instead. 200 is generous for a product at this
  // size; if it stops being, store a normalised column and index it.
  const candidates = await prisma.booking.findMany({
    where: { phone: { not: null }, shop: { smsEnabled: true } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      name: true,
      email: true,
      phone: true,
      manageToken: true,
      shop: {
        select: {
          members: {
            where: { role: "OWNER" },
            select: { user: { select: { email: true } } },
            take: 1,
          },
        },
      },
    },
  });

  const match = candidates.find((candidate) => toE164(candidate.phone) === from) ?? null;
  const artistEmail = match?.shop.members[0]?.user.email ?? "";

  if (!artistEmail) {
    // Nothing to forward to. Logged rather than dropped silently, because a
    // client is now waiting on an answer that will never come.
    console.warn(`[sms] inbound from ${from} matched no booking — not forwarded`);
    return twiml();
  }

  await sendClientReplyEmail({
    artistEmail,
    clientName: match?.name ?? null,
    clientEmail: match?.email ?? null,
    clientPhone: from,
    body,
    manageToken: match?.manageToken ?? null,
  });

  return twiml();
}
