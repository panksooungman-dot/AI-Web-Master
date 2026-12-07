import type { NextConfig } from "next";

/**
 * 개인정보가 나오는 비공개 화면(관리자·계약·출퇴근·급여명세서·입금 확인). components/layout/SiteChrome.tsx의
 * PLAIN_PREFIXES와 같은 목록이어야 하며, tests/layout/security-headers.test.ts가 둘이 어긋나지 않는지 확인한다.
 */
export const PRIVATE_PATH_PREFIXES = ["/admin", "/contract", "/clock", "/payslip", "/deposits"] as const;

const nextConfig: NextConfig = {
  transpilePackages: ["@cnbiz/ui", "@cnbiz/layout-primitives", "@cnbiz/utils"],
  images: {
    // Next.js 16은 여기에 등록한 품질만 쓴다(등록하지 않은 값은 가장 가까운 값으로 바뀐다). 메뉴 사진은 90으로 보여 준다.
    qualities: [75, 90],
    // 네이버 스마트플레이스 실제 고객 후기 사진(lib/content.ts의 CUSTOMER_REVIEWS)을 표시하기 위함.
    remotePatterns: [{ protocol: "https", hostname: "search.pstatic.net" }],
  },
  async headers() {
    return [
      {
        // 모든 화면: 브라우저가 파일 종류를 멋대로 추측하지 못하게 하고, 다른 사이트로 넘어갈 때 주소를 최소한만 넘긴다.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // 비공개 화면: 다른 사이트 안에 끼워 넣어 보여주는 것(클릭재킹)을 막고, 주소에 든 토큰이 외부로 새지 않게 주소를 아예 넘기지 않는다.
      ...PRIVATE_PATH_PREFIXES.map((prefix) => ({
        source: `${prefix}/:path*`,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
    ];
  },
};

export default nextConfig;
