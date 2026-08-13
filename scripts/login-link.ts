import { prisma } from "@/lib/db";
import { handleLabel } from "@/lib/brand";
import { generateToken, hashToken, loginTokenExpiry, LOGIN_TOKEN_TTL_MINUTES } from "@/lib/auth/tokens";

/**
 * Prints a sign-in link for an existing account, without sending email.
 *
 *   npm run login -- you@example.com
 *
 * For use while BOOKING_EMAILS_ENABLED is off, and for onboarding someone in
 * person before real email is wired up. It mints exactly the same token the
 * login form does — single-use, 15 minutes — so it is not a bypass, just a
 * different delivery channel.
 *
 * A script rather than a route on purpose: there is no way to reach this from
 * the running app, so it cannot become a way in on a deployed server.
 */
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run login -- you@example.com");
    process.exit(1);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      memberships: { select: { shop: { select: { slug: true, name: true } } }, take: 1 },
    },
  });

  if (!user || user.memberships.length === 0) {
    // Unlike the login form, this says so plainly — it runs on your own
    // machine, where there is nobody to enumerate accounts for.
    console.error(`No account with a shop for "${email}".`);
    const all = await prisma.user.findMany({
      where: { memberships: { some: {} } },
      select: { email: true },
      take: 20,
    });
    if (all.length) console.error("Accounts that exist:", all.map((u) => u.email).join(", "));
    process.exit(1);
  }

  const token = generateToken();
  await prisma.loginToken.create({
    data: { tokenHash: hashToken(token), email, expiresAt: loginTokenExpiry() },
  });

  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const shop = user.memberships[0].shop;

  console.log("");
  console.log(`  ${shop.name} — ${handleLabel(shop.slug)}`);
  console.log("");
  console.log(`  ${base}/login/verify?token=${token}`);
  console.log("");
  console.log(`  Works once. Expires in ${LOGIN_TOKEN_TTL_MINUTES} minutes.`);
  console.log("");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
