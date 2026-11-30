import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@cnbiz/ui", "@cnbiz/layout-primitives", "@cnbiz/utils"],
  images: {
    // Next.js 16은 여기에 등록한 품질만 쓴다(등록하지 않은 값은 가장 가까운 값으로 바뀐다). 메뉴 사진은 90으로 보여 준다.
    qualities: [75, 90],
    // 네이버 스마트플레이스 실제 고객 후기 사진(lib/content.ts의 CUSTOMER_REVIEWS)을 표시하기 위함.
    remotePatterns: [{ protocol: "https", hostname: "search.pstatic.net" }],
  },
};

export default nextConfig;
