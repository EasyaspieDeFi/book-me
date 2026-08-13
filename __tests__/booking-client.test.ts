import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * findOrCreateClient decides what identity a booking attaches to. The rules are
 * small but load-bearing: get them wrong and either every booking looks like a
 * new client (no history) or two people share a record (wrong history).
 */

const findUnique = vi.fn();
const create = vi.fn();
const update = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    client: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      create: (...args: unknown[]) => create(...args),
      update: (...args: unknown[]) => update(...args),
    },
  },
}));

const { findOrCreateClient } = await import("@/lib/booking/client");

beforeEach(() => {
  findUnique.mockReset();
  create.mockReset();
  update.mockReset();
});

const base = { shopId: "shop1", name: "Jordan Reyes", email: "jordan@example.com" };

describe("findOrCreateClient", () => {
  it("creates a client the first time an email is seen", async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({ id: "c1" });

    const id = await findOrCreateClient({ ...base, phone: "+15550000" });

    expect(id).toBe("c1");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ shopId: "shop1", email: "jordan@example.com" }),
      })
    );
  });

  it("reuses the existing client on a repeat booking", async () => {
    findUnique.mockResolvedValue({ id: "c1", phone: "+15550000" });
    update.mockResolvedValue({ id: "c1" });

    const id = await findOrCreateClient(base);

    expect(id).toBe("c1");
    expect(create).not.toHaveBeenCalled();
  });

  it("matches case-insensitively, so Jordan@ and jordan@ are one person", async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({ id: "c1" });

    await findOrCreateClient({ ...base, email: "  JORDAN@Example.com " });

    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { shopId_email: { shopId: "shop1", email: "jordan@example.com" } },
      })
    );
  });

  it("scopes to the shop, so the same client at two shops stays separate", async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({ id: "c2" });

    await findOrCreateClient({ ...base, shopId: "shop2" });

    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { shopId_email: { shopId: "shop2", email: base.email } } })
    );
  });

  it("takes the newer name — 'jordan' becoming 'Jordan Reyes' is an improvement", async () => {
    findUnique.mockResolvedValue({ id: "c1", phone: "+15550000" });
    update.mockResolvedValue({ id: "c1" });

    await findOrCreateClient({ ...base, name: "Jordan Reyes" });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ name: "Jordan Reyes" }) })
    );
  });

  it("fills a missing phone number", async () => {
    findUnique.mockResolvedValue({ id: "c1", phone: null });
    update.mockResolvedValue({ id: "c1" });

    await findOrCreateClient({ ...base, phone: "+15551111" });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ phone: "+15551111" }) })
    );
  });

  it("never overwrites a known phone with a blank one", async () => {
    findUnique.mockResolvedValue({ id: "c1", phone: "+15550000" });
    update.mockResolvedValue({ id: "c1" });

    await findOrCreateClient({ ...base, phone: "" });

    const data = update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("phone");
  });

  it("does not replace a known phone with a different one either", async () => {
    // The artist's saved number is the one they've been reaching them on.
    findUnique.mockResolvedValue({ id: "c1", phone: "+15550000" });
    update.mockResolvedValue({ id: "c1" });

    await findOrCreateClient({ ...base, phone: "+15559999" });

    expect(update.mock.calls[0][0].data).not.toHaveProperty("phone");
  });
});
