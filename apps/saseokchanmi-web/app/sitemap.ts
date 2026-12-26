import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-config";

/**
 * 마지막으로 내용을 고친 날(YYYY-MM-DD). 배포할 때마다 모든 페이지가 "방금 수정"으로 보이지 않도록 고정값을 쓴다.
 * 페이지 내용을 실제로 고쳤을 때 그 줄의 날짜만 새로 바꾼다.
 */
const UPDATED: Record<string, string> = {
  "/": "2026-12-17",
  "/about": "2026-12-17",
  "/menu": "2026-12-17",
  "/food": "2026-12-17",
  "/space": "2026-12-17",
  "/occasion": "2026-12-17",
  "/paju": "2026-12-17",
  "/review": "2026-12-17",
  "/location": "2026-12-17",
  "/reservation": "2026-12-17",
  "/privacy": "2026-12-27",
};

const ROUTES = [
  { path: "/", priority: 1, changeFrequency: "weekly" as const },
  { path: "/about", priority: 0.6, changeFrequency: "monthly" as const },
  { path: "/menu", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/food", priority: 0.7, changeFrequency: "monthly" as const },
  { path: "/space", priority: 0.6, changeFrequency: "monthly" as const },
  { path: "/occasion", priority: 0.8, changeFrequency: "monthly" as const },
  { path: "/paju", priority: 0.6, changeFrequency: "monthly" as const },
  { path: "/review", priority: 0.6, changeFrequency: "weekly" as const },
  { path: "/location", priority: 0.8, changeFrequency: "monthly" as const },
  { path: "/reservation", priority: 0.9, changeFrequency: "monthly" as const },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" as const },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: UPDATED[route.path],
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
