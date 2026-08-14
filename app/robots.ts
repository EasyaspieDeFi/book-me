import type { MetadataRoute } from "next";
import { appHostname } from "@/lib/domains/hostname";

/**
 * Artist pages are the growth loop, so crawling them is the point. Everything
 * behind a credential is not.
 *
 * `/book/manage/` matters most: that path carries a bearer token in the URL.
 * A crawler cannot guess one, but it can find one — in a referrer header, a
 * pasted link, a screenshot — and an indexed manage link is somebody else's
 * appointment, cancellable by anyone who searches for it.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/login", "/signup", "/book/manage/", "/api/"],
    },
    sitemap: `https://${appHostname()}/sitemap.xml`,
  };
}
