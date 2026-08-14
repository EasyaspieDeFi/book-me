import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifyInbound, helpReply, validateTwilioSignature } from "@/lib/sms/inbound";

const TOKEN = "test_auth_token_not_a_real_one";
const URL = "https://book.me/api/sms/inbound";

/** Signs the way Twilio does, so the validator is tested against the real scheme. */
function sign(url: string, params: Record<string, string>, token = TOKEN): string {
  const payload = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", token).update(payload, "utf8").digest("base64");
}

const params = {
  From: "+15551234567",
  To: "+15559990000",
  Body: "can I move to 3pm?",
  MessageSid: "SM123",
};

describe("validateTwilioSignature", () => {
  it("accepts a genuine Twilio request", () => {
    expect(
      validateTwilioSignature({
        url: URL,
        params,
        signature: sign(URL, params),
        authToken: TOKEN,
      })
    ).toBe(true);
  });

  it("rejects a forged request signed with the wrong token", () => {
    // Without this check, anyone could POST a fabricated reply and have us
    // email an artist arbitrary text while impersonating their client.
    expect(
      validateTwilioSignature({
        url: URL,
        params,
        signature: sign(URL, params, "attacker_guess"),
        authToken: TOKEN,
      })
    ).toBe(false);
  });

  it("rejects a request whose body was altered after signing", () => {
    const signature = sign(URL, params);
    expect(
      validateTwilioSignature({
        url: URL,
        params: { ...params, Body: "something else entirely" },
        signature,
        authToken: TOKEN,
      })
    ).toBe(false);
  });

  it("rejects a valid signature replayed against a different URL", () => {
    expect(
      validateTwilioSignature({
        url: "https://book.me/api/sms/inbound?evil=1",
        params,
        signature: sign(URL, params),
        authToken: TOKEN,
      })
    ).toBe(false);
  });

  it("rejects a missing signature or a missing token", () => {
    expect(
      validateTwilioSignature({ url: URL, params, signature: null, authToken: TOKEN })
    ).toBe(false);
    expect(
      validateTwilioSignature({ url: URL, params, signature: sign(URL, params), authToken: "" })
    ).toBe(false);
  });

  it("does not throw on a signature of the wrong length", () => {
    // timingSafeEqual throws on differing lengths — the length check has to
    // come first or a short signature is a 500 instead of a rejection.
    expect(() =>
      validateTwilioSignature({ url: URL, params, signature: "short", authToken: TOKEN })
    ).not.toThrow();
    expect(
      validateTwilioSignature({ url: URL, params, signature: "short", authToken: TOKEN })
    ).toBe(false);
  });

  it("is order-independent, since form params arrive unordered", () => {
    const reordered = {
      MessageSid: params.MessageSid,
      Body: params.Body,
      To: params.To,
      From: params.From,
    };
    expect(
      validateTwilioSignature({
        url: URL,
        params: reordered,
        signature: sign(URL, params),
        authToken: TOKEN,
      })
    ).toBe(true);
  });
});

describe("classifyInbound", () => {
  it("recognises the carrier-mandated opt-out words", () => {
    for (const word of ["STOP", "stop", " Stop ", "UNSUBSCRIBE", "quit", "STOPALL", "end"]) {
      expect(classifyInbound(word)).toBe("STOP");
    }
  });

  it("recognises HELP", () => {
    expect(classifyInbound("HELP")).toBe("HELP");
    expect(classifyInbound("info")).toBe("HELP");
  });

  it("does NOT treat a keyword inside a sentence as an opt-out", () => {
    // The important one. "Can I cancel my appointment?" is a question for the
    // artist; classifying it as STOP would silently end that client's
    // reminders and hide the message from the person who should answer it.
    expect(classifyInbound("Can I cancel my appointment?")).toBe("REPLY");
    expect(classifyInbound("please stop by at 3")).toBe("REPLY");
    expect(classifyInbound("do you need help with parking?")).toBe("REPLY");
  });

  it("tolerates trailing punctuation on a bare keyword", () => {
    expect(classifyInbound("STOP.")).toBe("STOP");
    expect(classifyInbound("stop!")).toBe("STOP");
  });

  it("treats an ordinary message as a reply", () => {
    expect(classifyInbound("can I move to 3pm?")).toBe("REPLY");
    expect(classifyInbound("")).toBe("REPLY");
  });
});

describe("helpReply", () => {
  it("says who we are and how to opt out", () => {
    expect(helpReply()).toMatch(/book-me/i);
    expect(helpReply()).toContain("STOP");
  });
});
