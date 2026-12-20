import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
    const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://wa-akg.app";

    if (!allowIndexing) {
        return {
            rules: [{ userAgent: "*", disallow: "/" }],
        };
    }

    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: ["/dashboard/", "/api/", "/auth/", "/swagger/"],
            },
        ],
        sitemap: `${baseUrl}/sitemap.xml`,
        host: baseUrl,
    };
}
