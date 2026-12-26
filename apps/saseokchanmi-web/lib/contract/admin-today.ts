import { buildPresence, fmtElapsed, type PresenceInput } from "./clock-presence";
import { isPhoneStale } from "./deposit";
import type { Reservation } from "./reservation";
import { confirmedWithin, isOtherCall } from "./reservation-calendar";

/** 관리자 첫 화면의 "오늘 할 일" 요약 (순수 함수). 예약·입금·출퇴근·계약 화면이 이미 쓰는 데이터를 그대로 받아 가공만 한다. */

export interface TodayInput {
  reservations: Reservation[];
  /** 한국 날짜 YYYY-MM-DD */
  today: string;
  deposits: { confirmedAt: string | null; receipt?: "needed" | "done"; unparsed?: boolean }[];
  lastIngestAt: string | null;
  employees: PresenceInput[];
  /** 직원 계약 목록의 상태 값(ContractStatus) */
  contractStatuses: string[];
  nowMs: number;
}

export type TodayTone = "ok" | "warn" | "neutral";

export interface TodayItem {
  key: "pending" | "visit" | "deposit" | "receipt" | "phone" | "clock" | "contract";
  label: string;
  /** 큰 글씨로 보여 줄 값 */
  value: string;
  /** 값 아래 보조 설명 */
  detail: string;
  /** warn이면 지금 사장님이 확인해야 하는 일이 있다는 뜻 */
  tone: TodayTone;
  href: string;
}

const ago = (iso: string, nowMs: number): string => {
  const min = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000));
  if (min < 1) return "방금 전";
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
};

export function buildTodaySummary(input: TodayInput): TodayItem[] {
  const { deposits, employees, nowMs } = input;

  const unconfirmed = deposits.filter((d) => !d.confirmedAt).length;
  const unparsed = deposits.filter((d) => d.unparsed && !d.confirmedAt).length;
  const receiptNeeded = deposits.filter((d) => d.receipt === "needed").length;

  const phoneStale = isPhoneStale(input.lastIngestAt, nowMs);
  const phoneNever = !input.lastIngestAt;

  const presence = buildPresence(employees, nowMs);
  const awaitingOwner = input.contractStatuses.filter((s) => s === "awaiting_owner").length;
  const unsubmitted = input.contractStatuses.filter((s) => s === "unsubmitted").length;

  const clockDetail =
    presence.missing.length > 0
      ? `퇴근 기록이 없는 직원: ${presence.missing.map((m) => m.name).join(", ")}`
      : presence.working.length > 0
        ? presence.working.map((w) => `${w.name} ${fmtElapsed(w.elapsedMin)}`).join(" · ")
        : "지금 출근 중인 직원이 없습니다.";

  // 통화 중 예약이 아닌 것은 세지 않는다(예약 화면의 "확인 대기"와 같은 기준).
  const pending = input.reservations.filter((r) => r.status === "pending" && !isOtherCall(r)).length;
  const todayVisit = confirmedWithin(input.reservations, input.today, 0, 1);
  const tomorrowVisit = confirmedWithin(input.reservations, input.today, 1, 1);

  return [
    {
      key: "pending",
      label: "확인할 예약 문의",
      value: `${pending}건`,
      detail: pending === 0 ? "확인을 기다리는 예약이 없습니다." : "예약 화면에서 확정하거나 취소해 주세요.",
      tone: pending > 0 ? "warn" : "ok",
      href: "/admin/reservations",
    },
    {
      key: "visit",
      label: "오늘 확정 예약",
      value: `${todayVisit.count}건 ${todayVisit.people}명`,
      detail: `내일 ${tomorrowVisit.count}건 ${tomorrowVisit.people}명`,
      tone: "neutral",
      href: "/admin/reservations",
    },
    {
      key: "deposit",
      label: "확인 안 된 입금",
      value: `${unconfirmed}건`,
      detail: unconfirmed === 0 ? "오늘 들어온 입금을 모두 확인했습니다." : unparsed > 0 ? `해석 실패 ${unparsed}건 포함 · 계산서와 대조해 확인해 주세요.` : "계산서와 금액을 대조해 확인해 주세요.",
      tone: unconfirmed > 0 ? "warn" : "ok",
      href: "/admin/deposits",
    },
    {
      key: "receipt",
      label: "현금영수증 발행 필요",
      value: `${receiptNeeded}건`,
      detail: receiptNeeded === 0 ? "발행할 현금영수증이 없습니다." : "포스기 ‘현금영수증’ 메뉴에서 발행한 뒤 ‘발행 완료’를 눌러 주세요.",
      tone: receiptNeeded > 0 ? "warn" : "ok",
      href: "/admin/deposits",
    },
    {
      key: "phone",
      label: "폰 연결",
      value: phoneNever ? "신호 없음" : phoneStale ? "끊김 의심" : "정상",
      detail: phoneNever
        ? "아직 폰에서 신호를 받은 적이 없습니다."
        : phoneStale
          ? `마지막 연결 ${ago(input.lastIngestAt as string, nowMs)} · MacroDroid가 멈췄는지 확인해 주세요.`
          : `마지막 연결 ${ago(input.lastIngestAt as string, nowMs)}`,
      tone: phoneStale ? "warn" : phoneNever ? "neutral" : "ok",
      href: "/admin/deposits",
    },
    {
      key: "clock",
      label: "지금 출근 중",
      value: `${presence.working.length}명`,
      detail: clockDetail,
      tone: presence.missing.length > 0 ? "warn" : "neutral",
      href: "/admin/clock",
    },
    {
      key: "contract",
      label: "사장님 서명 대기 계약",
      value: `${awaitingOwner}건`,
      detail: awaitingOwner > 0 ? "직원이 제출한 계약서에 서명해 주세요." : unsubmitted > 0 ? `직원 제출 대기 ${unsubmitted}건` : "서명을 기다리는 계약이 없습니다.",
      tone: awaitingOwner > 0 ? "warn" : "ok",
      href: "/admin/submissions",
    },
  ];
}
