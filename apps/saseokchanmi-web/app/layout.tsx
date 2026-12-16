import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MobileFloatingCTA } from "@/components/layout/MobileFloatingCTA";
import { DesktopDirectionsButton } from "@/components/layout/DesktopDirectionsButton";
import { ScrollToTopButton } from "@/components/layout/ScrollToTopButton";
import { SiteChrome, SiteMain } from "@/components/layout/SiteChrome";
import { NaverAnalytics } from "@/components/analytics/NaverAnalytics";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { restaurantJsonLd } from "@/lib/seo";
import {
  OG_DEFAULTS,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_URL,
  seoKeywords,
} from "@/lib/site-config";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TAGLINE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: seoKeywords("brand", "core", "gwangtan"),
  alternates: {
    canonical: "/",
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: SITE_TAGLINE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TAGLINE,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    // 2026-09-22 — 매장주가 네이버 서치어드바이저에서 발급받은 소유 확인 코드.
    other: {
      "naver-site-verification": "48d1759371bf2dbd946bfdfd31b3403946cfbe9b",
    },
    // 2026-09-23 — 매장주가 구글 서치콘솔(URL 접두어 방식)에서 발급받은 소유 확인 코드.
    google: "LewFF204UODbVCe_FJblBT1E-uksBlvL2c80c4TemFM",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className="antialiased">
      <body className="flex min-h-screen flex-col bg-background text-foreground">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(restaurantJsonLd()) }}
        />
        <SiteChrome>
          <NaverAnalytics />
          <GoogleAnalytics />
          <Header />
        </SiteChrome>
        <SiteMain>{children}</SiteMain>
        <SiteChrome>
          <Footer />
          <MobileFloatingCTA />
          <DesktopDirectionsButton />
          <ScrollToTopButton />
        </SiteChrome>
      </body>
    </html>
  );
}
