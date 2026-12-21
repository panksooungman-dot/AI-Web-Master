/**
 * 출근 위치 확인 (서버·화면 공용, 순수 함수).
 * - 사장님이 매장 위치와 허용 거리를 정하고 켜 두면, "출근"을 누를 때만 기기 위치가 매장 근처인지 본다. 퇴근은 어디서든 된다.
 * - 직원 위치는 확인에만 쓰고 저장하지 않는다.
 * - 위치는 기기가 알려 주는 값이라 완벽한 보안 장치는 아니다. 등록된 기기 + PIN에 더해 실수·대리 출근을 줄이는 보조 확인이다.
 */

export interface ClockGeoSettings {
  enabled: boolean;
  /** 매장 위도(WGS84). 아직 저장하지 않았으면 null */
  lat: number | null;
  lng: number | null;
  /** 매장에서 이 거리(m) 안이면 출근을 받는다 */
  radiusM: number;
  updatedAt: string;
}

export const DEFAULT_CLOCK_GEO: ClockGeoSettings = { enabled: false, lat: null, lng: null, radiusM: 200, updatedAt: "" };

/** 관리자 화면에서 고를 수 있는 허용 거리(m). 실내 GPS 오차를 감안해 기본은 200m. */
export const CLOCK_GEO_RADIUS_CHOICES = [100, 200, 300, 500] as const;

/** 기기가 알려 준 위치 오차(m)를 이 값까지만 봐준다. 오차가 큰 기기라고 아주 먼 곳까지 통과시키지 않기 위한 상한. */
const ACCURACY_SLACK_MAX_M = 100;

export interface GeoPosition {
  lat: number;
  lng: number;
  /** 위치 오차(m). 기기가 알려 주지 않으면 null */
  accuracy: number | null;
}

/** 켜져 있고 매장 위치도 저장돼 있어야 실제로 적용된다(위치를 아직 안 정했으면 출근을 막지 않는다). */
export const isGeoActive = (g: ClockGeoSettings): boolean => g.enabled && g.lat !== null && g.lng !== null;

const isLat = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= -90 && n <= 90;
const isLng = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= -180 && n <= 180;

/** 요청으로 받은 위치를 검사한다. 숫자가 아니거나 범위를 벗어나면 null. */
export function parsePosition(v: unknown): GeoPosition | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isLat(o.lat) || !isLng(o.lng)) return null;
  const acc = typeof o.accuracy === "number" && Number.isFinite(o.accuracy) && o.accuracy >= 0 ? o.accuracy : null;
  return { lat: o.lat, lng: o.lng, accuracy: acc };
}

/** 두 지점 사이의 거리(m, 하버사인). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type GeoCheck =
  | { ok: true; distanceM: number }
  | { ok: false; code: "geo-needed" | "geo-far"; error: string; distanceM?: number };

/** 출근 위치 확인. 설정이 꺼져 있거나 매장 위치가 없으면 항상 통과한다. */
export function checkClockGeo(g: ClockGeoSettings, pos: GeoPosition | null): GeoCheck {
  if (!isGeoActive(g)) return { ok: true, distanceM: 0 };
  if (!pos) {
    return { ok: false, code: "geo-needed", error: "출근은 매장 위치 확인이 필요합니다. 기기의 위치 권한을 허용한 뒤 다시 눌러 주세요." };
  }
  const d = distanceM({ lat: g.lat as number, lng: g.lng as number }, pos);
  const slack = Math.min(pos.accuracy ?? 0, ACCURACY_SLACK_MAX_M);
  if (d - slack <= g.radiusM) return { ok: true, distanceM: d };
  const shown = Math.max(10, Math.round(d / 10) * 10);
  return {
    ok: false,
    code: "geo-far",
    distanceM: d,
    error: `매장에서 약 ${shown.toLocaleString("ko-KR")}m 떨어져 있어 출근을 기록할 수 없습니다. 매장 안에서 다시 눌러 주세요. 계속 안 되면 사장님께 말씀해 주세요.`,
  };
}

export type GeoPatch = { enabled?: boolean; lat?: number; lng?: number; radiusM?: number };

/** 관리자가 보낸 설정을 검사한다. 보낸 항목만 돌려준다. */
export function parseClockGeoPatch(v: unknown): { ok: true; value: GeoPatch } | { ok: false; error: string } {
  if (typeof v !== "object" || v === null) return { ok: false, error: "설정 내용을 확인해 주세요." };
  const o = v as Record<string, unknown>;
  const out: GeoPatch = {};
  if ("enabled" in o) {
    if (typeof o.enabled !== "boolean") return { ok: false, error: "켜기·끄기 값을 확인해 주세요." };
    out.enabled = o.enabled;
  }
  if ("lat" in o || "lng" in o) {
    if (!isLat(o.lat) || !isLng(o.lng)) return { ok: false, error: "매장 위치(위도·경도)를 확인해 주세요." };
    out.lat = o.lat;
    out.lng = o.lng;
  }
  if ("radiusM" in o) {
    if (typeof o.radiusM !== "number" || !(CLOCK_GEO_RADIUS_CHOICES as readonly number[]).includes(o.radiusM)) {
      return { ok: false, error: `허용 거리는 ${CLOCK_GEO_RADIUS_CHOICES.join(", ")}m 중에서 골라 주세요.` };
    }
    out.radiusM = o.radiusM;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "바꿀 내용이 없습니다." };
  return { ok: true, value: out };
}

/** 저장된 값(오래된 데이터·손상 포함)을 안전하게 설정 객체로 만든다. */
export function normalizeClockGeo(v: unknown): ClockGeoSettings {
  if (typeof v !== "object" || v === null) return { ...DEFAULT_CLOCK_GEO };
  const o = v as Record<string, unknown>;
  const hasPlace = isLat(o.lat) && isLng(o.lng);
  const radius = typeof o.radiusM === "number" && (CLOCK_GEO_RADIUS_CHOICES as readonly number[]).includes(o.radiusM) ? o.radiusM : DEFAULT_CLOCK_GEO.radiusM;
  return {
    enabled: o.enabled === true,
    lat: hasPlace ? (o.lat as number) : null,
    lng: hasPlace ? (o.lng as number) : null,
    radiusM: radius,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}
