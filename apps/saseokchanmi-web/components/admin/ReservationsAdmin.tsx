"use client";

import { isOpenHours } from "@/lib/contract/open-hours";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { maskPhone, NOTICE_KIND_LABEL, NOTICE_STATE_LABEL, noticesFor, type NoticeEntry } from "@/lib/contract/notice-log";
import { noticeText, smsKind } from "@/lib/contract/notice-text";
import { smsRetry, type SmsRetry } from "@/lib/contract/notice-retry";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import {
  dowLabel, isMobile, noticeKey,
  parseReservationText,
  STATUS_LABEL,
  type MissingField,
  type Reservation,
  type ReservationFields,
  type ReservationStatus,
} from "@/lib/contract/reservation";
import { CONTACT } from "@/lib/site-config";
import { cardGrid, channelStyle, ReservationCalendar } from "./ReservationCalendar";
import { remindInfo, callGroup, channelOf, CHANNEL_LABEL, confirmedWithin, isExpired, isOtherCall, needsCheck, receivedStamp, matchesReservation, sortPending, type ReservationChannel } from "@/lib/contract/reservation-calendar";
import { Badge, btnOutline, btnPrimary, FoldPanel, inputCls, Notice, Panel } from "./ui";
import DepositBox, { type DepositChange } from "./DepositBox";
import { depositUnpaid, needsDeposit, type DepositHint } from "@/lib/contract/reservation-deposit";
import { unseenFollowUps, sameDayDuplicates } from "@/lib/contract/reservation-followup";
import FollowUpBox from "./FollowUpBox";
import SeatPicker from "./SeatPicker";
import BriefingPanel from "./BriefingPanel";
import VisitBox from "./VisitBox";

type View = { today: string; items: Reservation[]; counts: { pending: number; today: number; tomorrow: number }; depositHints?: Record<string, DepositHint> };
type Draft = { fields: ReservationFields; missing: MissingField[]; raw: string; source: "paste" | "manual" };
// 같은 예약이 달력과 목록에 함께 보이므로, 어느 쪽에서 고치는지(place)도 기억한다.
type Place = "list" | "calendar" | "tomorrow" | "briefing" | "fresh";
type Tab = "upcoming" | "calendar" | "past";
type Main = "today" | "check" | "all";
type Layout = "grid" | "list";
const PENDING_PREVIEW = 4;
// v2: 접어 보기가 기본이 되도록 저장 이름을 바꿨다.
const LAYOUT_KEY = "reservation-layout-v2";
const PENDING_LAYOUT_KEY = "reservation-pending-layout-v2";

/** 고른 보기(펼쳐·접어)를 이 기기에 기억한다. 저장소를 못 쓰는 브라우저에서는 접어 보기로 시작한다. */
function useStoredLayout(key: string): [Layout, (next: Layout) => void] {
  const [layout, setLayout] = useState<Layout>("list");
  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (window.localStorage.getItem(key) === "grid") setLayout("grid");
      } catch {}
    });
  }, [key]);
  const choose = (next: Layout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {}
  };
  return [layout, choose];
}
type Editing = { id: string; place: Place; fields: ReservationFields } | null;

const FIELD_LABEL: Record<MissingField, string> = { date: "날짜", time: "시간", people: "인원", name: "이름", phone: "연락처" };
const emptyFields = (): ReservationFields => ({ name: "", phone: "", date: "", time: "", people: 0, note: "" });
const when = (r: { date: string; time: string }) => (r.date ? `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8))}(${dowLabel(r.date)})${r.time ? ` ${r.time}` : ""}` : "날짜 미확인");
const confirmable = (f: ReservationFields) => Boolean(f.date && f.time && f.people > 0);

/** 예약 관리: 통화 요약을 붙여넣으면 예약 항목으로 정리해 주고, 사장님이 확인한 뒤 저장한다. 폰에서 자동으로 받은 요약은 "확인 대기"로 쌓인다. */
const REFRESH_MS = 180_000;

export function ReservationsAdmin() {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [raw, setRaw] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [main, setMain] = useState<Main>("today");
  const tabTop = useRef<HTMLDivElement>(null);
  const [tabClicks, setTabClicks] = useState(0);
  const [query, setQuery] = useState("");
  const [morePending, setMorePending] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const [showInquiry, setShowInquiry] = useState(false);
  const [channel, setChannel] = useState<ReservationChannel | "all">("all");
  const [layout, chooseLayout] = useStoredLayout(LAYOUT_KEY);
  const [pendingLayout, choosePendingLayout] = useStoredLayout(PENDING_LAYOUT_KEY);

  // 늦게 도착한 옛 응답이 새 내용을 덮지 않게 마지막 요청만 반영한다.
  const loadSeq = useRef(0);
  const shown = useRef("");
  const [tick, setTick] = useState(0);
  /** quiet는 자동 새로고침: 실패해도 안내를 지우거나 띄우지 않고, 바뀐 것이 없으면 화면을 그대로 둔다. */
  const load = useCallback(async (quiet = false) => {
    const seq = ++loadSeq.current;
    const r = await adminApi<View>("/api/admin/reservations");
    if (seq !== loadSeq.current) return;
    if (!r.ok) {
      if (!quiet) setError(r.error);
      return;
    }
    const next = { today: r.today, items: r.items, counts: r.counts, depositHints: r.depositHints };
    const text = JSON.stringify(next);
    if (!quiet) setError("");
    if (quiet && text === shown.current) return setTick((n) => n + 1);
    shown.current = text;
    setView(next);
  }, []);

  // 알림 발송 기록(솔라피). 화면을 열 때와 처리한 뒤에 다시 읽고, 못 읽어도 예약 화면은 그대로 쓴다.
  const [log, setLog] = useState<{ items: NoticeEntry[]; configured: boolean; error: string } | null>(null);
  // 새로고침을 눌러도 목록이 그대로면 안 되는 것처럼 보여서, 읽는 중과 읽은 시각을 적는다.
  const [logBusy, setLogBusy] = useState(false);
  const [logAt, setLogAt] = useState("");
  const loadLog = useCallback(async () => {
    setLogBusy(true);
    const r = await adminApi<{ configured: boolean; items: NoticeEntry[] }>("/api/admin/reservations/notices");
    setLog(r.ok ? { items: r.items ?? [], configured: r.configured, error: "" } : { items: [], configured: true, error: r.error ?? "발송 기록을 읽지 못했습니다." });
    setLogAt(toKstLocal(new Date().toISOString()).slice(11));
    setLogBusy(false);
  }, []);
  useEffect(() => {
    if (view) queueMicrotask(() => void loadLog());
  }, [view, loadLog]);

  const [appState, setAppState] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const syncApp = useCallback(async () => {
    const r = await adminApi<{ configured: boolean; added: number; updated: number; removed: number }>("/api/admin/reservations/sync-app", { method: "POST" });
    if (!r.ok) return setAppState({ tone: "error", text: r.error ?? "앱 예약을 가져오지 못했습니다." });
    if (!r.configured) return;
    setAppState({ tone: "ok", text: "앱 예약을 함께 표시합니다. 여기서 확정·취소하면 앱에도 반영됩니다." });
    if (r.added || r.updated || r.removed) await load(true);
  }, [load]);

  useEffect(() => {
    queueMicrotask(() => void load().then(syncApp));
  }, [load, syncApp]);

  // 화면을 켜 둔 동안 새 예약이 저절로 보이게 영업시간에는 3분마다, 그리고 다른 앱에서 돌아올 때 다시 읽는다.
  // 카드를 고치는 중이거나 처리 중일 때는 화면이 움직이지 않게 건너뛴다.
  const paused = busy || !!editing;
  useEffect(() => {
    if (paused) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true).then(syncApp);
    };
    const timer = window.setInterval(() => {
      if (isOpenHours(Date.now())) refresh();
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [paused, load, syncApp]);

  // 보기 전환 줄이 화면 아래에 떠 있을 때 누르면 바뀐 내용이 화면 밖에 열리므로, 그 자리로 올려 준다.
  useEffect(() => {
    if (!tabClicks) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tabTop.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [tabClicks]);

  const groups = useMemo(() => {
    const items = (view?.items ?? []).filter((r) => channel === "all" || channelOf(r) === channel);
    const today = view?.today ?? "";
    // 오늘 받은 것은 종류와 상관없이 맨 위에 모으고, 아래 목록에서는 뺀다.
    const fresh = items.filter((r) => r.status === "pending" && !isExpired(r, today) && toKstLocal(r.createdAt).slice(0, 10) === today).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const older = items.filter((r) => !fresh.includes(r));
    return {
      fresh,
      pending: sortPending(older.filter((r) => needsCheck(r, today))),
      inquiry: sortPending(older.filter((r) => callGroup(r) === "inquiry")),
      etc: sortPending(older.filter((r) => callGroup(r) === "etc")),
      upcoming: items.filter((r) => r.status === "confirmed" && r.date >= today),
      past: items.filter((r) => r.status === "cancelled" || (r.status === "confirmed" && r.date < today) || (isExpired(r, today) && !isOtherCall(r))).reverse(),
    };
  }, [view, channel]);

  // 성공 알림은 잠시 뒤 사라지고, 실패 알림은 닫을 때까지 남는다.
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  function parse() {
    const today = toKstLocal(new Date().toISOString()).slice(0, 10);
    const { missing, ...fields } = parseReservationText(raw, today, { ignorePhones: [CONTACT.phone] });
    setNotice("");
    setDraft({ fields, missing, raw, source: "paste" });
  }

  async function run(job: () => ReturnType<typeof adminApi>, okText: string): Promise<boolean> {
    setBusy(true);
    setError("");
    setNotice("");
    const r = await job();
    setBusy(false);
    if (!r.ok) {
      setError(r.error ?? "처리하지 못했습니다.");
      return false;
    }
    setNotice(okText);
    await load();
    return true;
  }

  async function saveDraft(status: ReservationStatus) {
    if (!draft) return;
    const ok = await run(() => adminApi("/api/admin/reservations", { method: "POST", body: { ...draft.fields, status, raw: draft.raw, source: draft.source } }), status === "confirmed" ? "예약을 확정했습니다." : "확인 대기로 저장했습니다.");
    if (ok) {
      setDraft(null);
      setRaw("");
      setAdding(false);
      setChannel("all"); // 방금 저장한 예약이 걸러져 안 보이는 일이 없게
    }
  }

  /** 달력에서 고른 날짜를 넣은 입력 칸을 연다. */
  function addOn(date: string) {
    setNotice("");
    setDraft({ fields: { ...emptyFields(), date }, missing: [], raw: "", source: "manual" });
    setAdding(true);
    // 팝업이 닫히며 화면 위치가 되돌아간 뒤에 입력 칸으로 옮긴다.
    window.setTimeout(() => document.getElementById("add-reservation")?.scrollIntoView({ block: "start" }), 200);
  }

  async function saveEdit() {
    if (!editing) return;
    const ok = await run(() => adminApi(`/api/admin/reservations/${editing.id}`, { method: "PATCH", body: editing.fields }), "예약을 고쳤습니다.");
    if (ok) setEditing(null);
  }

  const setStatus = (r: Reservation, status: ReservationStatus, okText: string) => run(() => adminApi(`/api/admin/reservations/${r.id}`, { method: "PATCH", body: { status } }), okText);

  async function remove(r: Reservation) {
    if (!window.confirm(`${when(r)} ${r.name || "이름 미확인"} 예약을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    await run(() => adminApi(`/api/admin/reservations/${r.id}`, { method: "DELETE" }), "예약을 삭제했습니다.");
  }

  async function cancel(r: Reservation) {
    const what = r.status === "pending" ? "문의를" : "예약을";
    if (!window.confirm(`${when(r)} ${r.name || "이름 미확인"}${r.people ? ` ${r.people}명` : ""}\n\n이 ${what} 취소할까요? 손님께 메시지는 가지 않습니다.`)) return;
    await setStatus(r, "cancelled", `${what} 취소했습니다.`);
  }

  async function appAction(r: Reservation, action: "confirm" | "cancel") {
    const who = `${when(r)} ${r.name || "이름 미확인"}${r.people ? ` ${r.people}명` : ""}`;
    const ask =
      action === "confirm"
        ? `${who}\n\n확정하면 손님께 확정 안내(알림톡 또는 문자)가 바로 나갑니다. 되돌릴 수 없습니다.${unpaidWarning(r)}`
        : `${who}\n\n취소할까요? 앱에도 취소로 표시됩니다. 손님께 메시지는 가지 않습니다.`;
    if (!window.confirm(ask)) return;
    setBusy(true);
    setError("");
    setNotice("");
    const res = await adminApi<{ already?: boolean; channel?: string | null }>(`/api/admin/reservations/${r.id}/app-action`, { method: "POST", body: { action } });
    await load();
    setBusy(false);
    // 카드가 화면 아래쪽에 있어도 실패를 놓치지 않게 창으로 알린다.
    if (!res.ok) return window.alert(res.error ?? "처리하지 못했습니다.");
    if (action === "cancel") setNotice("앱 예약을 취소했습니다.");
    else setNotice(res.already ? "이미 확정된 예약이라 안내를 다시 보내지 않았습니다." : `확정했고 손님께 ${res.channel === "sms" ? "문자" : "카카오톡"} 안내를 보냈습니다.`);
  }

  async function notify(r: Reservation) {
    const who = `${when(r)} ${r.name || "이름 미확인"} ${r.people}명 (${r.phone})`;
    if (!window.confirm(`${who}\n\n확정하고 손님께 확정 안내(알림톡 또는 문자)를 보냅니다. 되돌릴 수 없습니다.${unpaidWarning(r)}`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    const res = await adminApi(`/api/admin/reservations/${r.id}/notify`, { method: "POST" });
    await load();
    setBusy(false);
    if (!res.ok) return window.alert(res.error ?? "보내지 못했습니다.");
    setNotice("확정했고 손님께 안내 발송을 접수했습니다.");
  }

  // 누른 것을 저장할 뿐이고, 문자가 실제로 갔는지는 알 수 없다.
  const markSms = (r: Reservation, noticeId: string, done: boolean) =>
    run(() => adminApi(`/api/admin/reservations/${r.id}/sms-done`, { method: "POST", body: { noticeId, done } }), done ? "문자 보냄으로 표시했습니다." : "표시를 지웠습니다.");

  function confirmSms(e: React.MouseEvent, x: SmsRetry, phone: string) {
    const r = x.reservation;
    if (!window.confirm(`${phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3")}\n${r.name || "이름 미확인"} · ${when(r)}\n\n번호가 맞으면 문자 앱을 엽니다. (${x.label} 글)`)) e.preventDefault();
  }

  async function removeEtc(ids: string[]) {
    if (!window.confirm(`기타 통화 ${ids.length}건을 모두 삭제할까요? 되돌릴 수 없습니다.\n\n저장해 둔 손님의 통화가 섞여 있을 수 있으니 먼저 펼쳐 확인해 주세요.`)) return;
    await run(() => adminApi("/api/admin/reservations/delete-etc", { method: "POST", body: { ids } }), `기타 통화 ${ids.length}건을 삭제했습니다.`);
  }

  // 화면을 열거나 다시 읽은 때의 한국 시각(전날 안내가 아직 남았는지 판단)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick은 시각을 다시 재려고 넣는다
  const nowLocal = useMemo(() => (view ? toKstLocal(new Date().toISOString()) : ""), [view, tick]);
  const tomorrowDate = view ? new Date(Date.parse(`${view.today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : "";
  const tomorrow = (view?.items ?? [])
    .filter((r) => r.date === tomorrowDate && r.status !== "cancelled" && !isOtherCall(r))
    .sort((a, b) => (a.status === b.status ? a.time.localeCompare(b.time) : a.status === "pending" ? -1 : 1));
  const tomorrowWaiting = tomorrow.filter((r) => r.status === "pending").length;

  const unpaid = (view?.items ?? []).filter((r) => depositUnpaid(r) && (!r.date || r.date >= (view?.today ?? "")));
  const updated = (view?.items ?? []).filter((r) => unseenFollowUps(r).length);
  // 예약금 확인 안내를 보낼 수 있는 예약: 날짜·시간·인원·휴대전화가 있고, 이 내용으로 아직 안 보낸 것.
  const canDepositNotice = (r: Reservation) => !r.appDeposit && r.status !== "cancelled" && !!r.time && r.people > 0 && !!r.date && r.date >= (view?.today ?? "") && isMobile(r.phone) && r.depositSentKey !== noticeKey(r);
  const depositQuestion = (r: Reservation) =>
    `손님(${r.phone})께 예약금 확인 안내를 보낼까요?\n\n${noticeText("deposit", r)}\n\n${r.confirmSentKey === noticeKey(r) ? "※ 이 손님께는 확정 안내를 이미 보냈습니다.\n" : ""}'확인'을 누르면 보내고 확정합니다. 되돌릴 수 없습니다.\n'취소'를 누르면 보내지 않습니다.`;
  // 앱 예약은 앱의 안내 서버로 보내 앱에도 보낸 것으로 남긴다.
  const postDepositNotice = (r: Reservation) =>
    run(
      () => (r.source === "app" ? adminApi(`/api/admin/reservations/${r.id}/app-action`, { method: "POST", body: { action: "deposit" } }) : adminApi(`/api/admin/reservations/${r.id}/deposit-notice`, { method: "POST" })),
      "예약금 확인 안내를 보내고 확정했습니다.",
    );
  async function sendDepositNotice(r: Reservation) {
    if (window.confirm(depositQuestion(r))) await postDepositNotice(r);
  }
  async function saveDeposit(r: Reservation, c: DepositChange) {
    const ok = await run(() => adminApi(`/api/admin/reservations/${r.id}/deposit`, { method: "POST", body: c }), "예약금 내용을 저장했습니다.");
    // 처음 입금 확인을 누른 때에만 묻는다. 나중에는 카드의 "보내기" 버튼으로 보낸다.
    if (ok && c.paid && !r.deposit?.paid && canDepositNotice(r)) await sendDepositNotice(r);
  }
  const unpaidWarning = (r: Reservation) => (depositUnpaid(r) ? "\n\n※ 예약금 입금이 아직 확인되지 않았습니다." : "");

  const saveSeats = (r: Reservation, seats: string[]) => run(() => adminApi(`/api/admin/reservations/${r.id}/seats`, { method: "POST", body: { seats } }), "자리를 저장했습니다.");

  const card = (r: Reservation, place: Place) => (
    <ReservationCard
      key={r.id}
      r={r}
      today={view?.today ?? ""}
      nowLocal={nowLocal}
      notices={noticesFor(log?.items ?? [], r)}
      depositHint={view?.depositHints?.[r.id] ?? null}
      onFollowUp={(followUpId, apply) => void run(() => adminApi(`/api/admin/reservations/${r.id}/followup`, { method: "POST", body: { followUpId, apply } }), apply ? "바뀐 내용을 반영했습니다." : "확인했습니다.")}
      allItems={view?.items ?? []}
      onSeats={(seats) => saveSeats(r, seats)}
      onVisitLink={() => void run(() => adminApi(`/api/admin/reservations/${r.id}/visit`, { method: "POST" }), "확인 링크를 만들었습니다. '문자로 보내기'를 눌러 주세요.")}
      onDeposit={(c) => void saveDeposit(r, c)}
      onDepositNotice={canDepositNotice(r) && r.deposit?.paid ? () => void sendDepositNotice(r) : null}
      busy={busy}
      editing={editing?.id === r.id && editing.place === place ? editing : null}
      onEdit={() => {
        setError("");
        setEditing({ id: r.id, place, fields: { name: r.name, phone: r.phone, date: r.date, time: r.time, people: r.people, note: r.note } });
      }}
      onEditChange={(fields) => setEditing({ id: r.id, place, fields })}
      onSaveEdit={() => void saveEdit()}
      onCancelEdit={() => setEditing(null)}
      onConfirm={() => void setStatus(r, "confirmed", "예약을 확정했습니다.")}
      onCancel={() => void cancel(r)}
      onRemove={() => void remove(r)}
      onApp={(action) => void appAction(r, action)}
      onNotify={() => void notify(r)}
    />
  );

  const today = view?.today ?? "";
  const items = view?.items ?? [];
  const row = (r: Reservation, place: Place) => (
    <ReservationRow
      key={r.id}
      r={r}
      today={today}
      nowLocal={nowLocal}
      allItems={items}
      onClose={() => {
        if (editing?.id === r.id) setEditing(null);
      }}
    >
      {card(r, place)}
    </ReservationRow>
  );
  const cards = (rs: Reservation[], mode: Layout, place: Place = "list") =>
    mode === "list" ? <ul className="space-y-2">{rs.map((r) => row(r, place))}</ul> : <ul className={cardGrid}>{rs.map((r) => card(r, place))}</ul>;
  const waiting = items.filter((r) => needsCheck(r, today));
  const summary = [
    { label: "확인 대기", count: waiting.length, people: null, warn: waiting.length > 0 },
    { label: "오늘", ...confirmedWithin(items, today || "2000-01-01", 0, 1), warn: false },
    { label: "내일", ...confirmedWithin(items, today || "2000-01-01", 1, 1), warn: false },
    { label: "7일 안", ...confirmedWithin(items, today || "2000-01-01", 0, 7), warn: false },
  ];
  const shownPending = morePending ? groups.pending : groups.pending.slice(0, PENDING_PREVIEW);
  const hiddenPending = groups.pending.slice(PENDING_PREVIEW);
  const hiddenUndated = hiddenPending.filter((r) => !r.date).length;
  // 버튼의 건수는 지금 보는 목록과 맞춘다: 확인할 것에서는 확인 대기, 전체 예약에서는 예정.
  const active = main === "check" ? waiting : items.filter((r) => r.status === "confirmed" && r.date >= today);
  const channelWaiting = waiting.filter((r) => channel === "all" || channelOf(r) === channel).length;
  const channels = (["all", "app", "call", "naver", "direct"] as const).map((id) => ({
    id,
    label: id === "all" ? "전체" : CHANNEL_LABEL[id],
    count: id === "all" ? active.length : active.filter((r) => channelOf(r) === id).length,
  }));
  const list = tab === "past" ? groups.past : groups.upcoming;
  const found = list.filter((r) => matchesReservation(r, query));
  const tabs: { id: Tab; label: string }[] = [
    { id: "upcoming", label: `예정 ${groups.upcoming.length}` },
    { id: "calendar", label: "달력" },
    { id: "past", label: `지난·취소 ${groups.past.length}` },
  ];

  const mains: { id: Main; label: string }[] = [
    { id: "today", label: "오늘" },
    { id: "check", label: `확인할 것 ${waiting.length}` },
    { id: "all", label: "전체 예약" },
  ];

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">예약</h1>
        <button type="button" className={adding ? btnOutline : btnPrimary} aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          {adding ? "입력 닫기" : "+ 예약 추가"}
        </button>
      </div>

      {error && !view ? <Notice tone="error">{error}</Notice> : null}
      {appState?.tone === "error" ? <Notice tone="error">{`앱 예약: ${appState.text}`}</Notice> : null}
      {appState?.tone === "ok" ? <p className="text-xs text-muted">{appState.text}</p> : null}

      {adding ? (
      <div id="add-reservation" className="scroll-mt-4">
      <Panel title="예약 추가">
        <div className="space-y-3">
          <label htmlFor="res-raw" className="block text-sm font-semibold text-foreground">
            통화 요약 붙여넣기
          </label>
          <textarea
            id="res-raw"
            className={`${inputCls} min-h-28`}
            maxLength={4000}
            placeholder="갤럭시 전화 앱의 통화 요약을 복사해 붙여넣으세요. 예) 김철수님이 12월 28일 저녁 6시에 12명 송년회 예약을 문의했습니다. 연락처는 010-1234-5678입니다."
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy || raw.trim().length < 5} onClick={parse}>
              정리하기
            </button>
            <button
              type="button"
              className={btnOutline}
              disabled={busy}
              onClick={() => {
                setNotice("");
                setDraft({ fields: emptyFields(), missing: [], raw: "", source: "manual" });
              }}
            >
              직접 입력
            </button>
          </div>
        </div>
        {draft ? (
          <div className="mt-4 rounded-xl border border-secondary bg-secondary/20 p-4">
            {draft.source === "paste" ? (
              draft.missing.length ? (
                <p className="mb-3 text-sm font-semibold text-amber-800">읽지 못한 항목이 있습니다: {draft.missing.map((m) => FIELD_LABEL[m]).join(", ")}. 직접 채워 주세요.</p>
              ) : (
                <p className="mb-3 text-sm font-semibold text-emerald-800">모든 항목을 읽었습니다. 맞는지 확인해 주세요.</p>
              )
            ) : null}
            <ReservationForm fields={draft.fields} missing={draft.missing} onChange={(fields) => setDraft({ ...draft, fields })} />
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={busy || !confirmable(draft.fields)} onClick={() => void saveDraft("confirmed")}>
                확정으로 저장
              </button>
              <button type="button" className={btnOutline} disabled={busy} onClick={() => void saveDraft("pending")}>
                확인 대기로 저장
              </button>
              <button type="button" className={btnOutline} disabled={busy} onClick={() => setDraft(null)}>
                취소
              </button>
            </div>
            {!confirmable(draft.fields) ? <p className="mt-2 text-xs text-muted">날짜, 시간, 인원이 모두 있어야 확정할 수 있습니다.</p> : null}
          </div>
        ) : null}
      </Panel>
      </div>
      ) : null}

      <div ref={tabTop} aria-hidden className="!mt-0" />
      {/* 큰 갈래는 한 줄로 화면 위에 남는다. */}
      <div className="sticky top-0 z-20 -mx-4 bg-background px-4 py-2 sm:-mx-6 sm:px-6">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-secondary/40 p-1 sm:max-w-md" role="group" aria-label="예약 갈래">
          {mains.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={main === t.id}
              onClick={() => {
                setMain(t.id);
                setEditing(null);
                setTabClicks((n) => n + 1);
              }}
              className={`min-h-10 whitespace-nowrap rounded-lg px-2 text-sm font-semibold tabular-nums transition-colors ${main === t.id ? "bg-white text-primary shadow-sm" : "text-muted hover:text-foreground"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!view ? (
        error ? null : <p className="text-sm text-muted">불러오는 중입니다...</p>
      ) : main === "today" ? (
        <>
      {view ? (
        <BriefingPanel
          items={view.items}
          today={view.today}
          renderCard={(r) => card(r, "briefing")}
          notices={{ log, nowLocal, busy, confirmSms, markSms: (r, id) => void markSms(r, id, true) }}
        />
      ) : null}

      {view ? (
        <dl className="grid grid-cols-4 gap-1.5 sm:gap-3">
          {summary.map((x) => (
            <div key={x.label} className={`rounded-xl border px-1 py-2 text-center sm:p-4 sm:text-left ${x.warn ? "border-amber-300 bg-amber-50" : "border-secondary bg-white"}`}>
              <dt className="text-xs font-semibold text-muted">{x.label}</dt>
              <dd className={`mt-0.5 text-xl font-bold tabular-nums sm:text-2xl ${x.warn ? "text-amber-800" : "text-foreground"}`}>
                {x.count}
                <span className="text-sm font-semibold">건</span>
                {x.people ? <span className="block text-xs font-semibold text-muted sm:ml-2 sm:inline sm:text-sm">{x.people}명</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {updated.length ? (
        <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
          <b>업데이트된 예약 {updated.length}건</b>
          <span className="ml-2 text-xs text-foreground">{updated.map((r) => `${r.date ? when({ date: r.date, time: "" }) : "날짜 미확인"} ${r.name || "이름 미확인"}`).join(" · ")}</span>
        </p>
      ) : null}
      {unpaid.length ? (
        <p className="rounded-xl border border-red-200 bg-red-50/70 px-3 py-2.5 text-sm text-red-700">
          <b>예약금 미입금 {unpaid.length}건</b>
          <span className="ml-2 text-xs text-foreground">{unpaid.map((r) => `${r.date ? when({ date: r.date, time: "" }) : "날짜 미확인"} ${r.name || "이름 미확인"} ${r.people}명`).join(" · ")}</span>
        </p>
      ) : null}
      {tomorrow.length ? (
        <section aria-label="내일 방문" className={`rounded-xl border p-3 sm:p-4 ${tomorrowWaiting ? "border-red-200 bg-red-50/60" : "border-secondary bg-white"}`}>
          <h2 className="mb-2 text-base font-bold text-foreground">
            내일 방문 {tomorrow.length}건
            {tomorrowWaiting ? <span className="ml-2 text-sm text-red-700">확정 전 {tomorrowWaiting}건</span> : null}
          </h2>
          <ul className="space-y-2">{tomorrow.map((r) => row(r, "tomorrow"))}</ul>
        </section>
      ) : null}

      <FoldPanel title="알림 발송 기록 (최근 7일)" defaultOpen={false}>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnOutline} disabled={logBusy} onClick={() => void loadLog()}>
              {logBusy ? "확인 중…" : "새로고침"}
            </button>
            <span role="status" className="text-xs tabular-nums text-muted">
              {!logBusy && logAt ? `${logAt}에 확인했습니다` : ""}
            </span>
          </div>
          {log?.error ? <p className="text-sm font-semibold text-red-700">{log.error}</p> : null}
          {log && !log.configured ? <p className="text-sm text-muted">서버에 솔라피 키가 설정되어 있지 않습니다.</p> : null}
          {log && log.configured && !log.error && !log.items.length ? <p className="text-sm text-muted">보낸 예약 알림이 없습니다.</p> : null}
          <ul className="divide-y divide-secondary">
            {(log?.items ?? []).slice(0, 50).map((e) => {
              const retry = view ? smsRetry(e, view.items, view.today) : null;
              const done = retry?.reservation.smsDone?.includes(e.id) ?? false;
              return (
              <li key={e.id} className="py-2 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge tone={e.state === "ok" ? "ok" : "warn"}>{NOTICE_STATE_LABEL[e.state]}</Badge>
                  <b className="text-foreground">{NOTICE_KIND_LABEL[e.kind]}</b>
                  <span className="tabular-nums text-muted">
                    {e.at ? toKstLocal(e.at).slice(5).replace("T", " ") : ""} · {e.channel}
                  </span>
                </p>
                <p className="mt-0.5 tabular-nums text-muted">
                  {e.name ? `${e.name} ` : ""}
                  {maskPhone(e.phone)}
                </p>
                {e.reason ? <p className="mt-0.5 break-words text-xs text-red-700">{e.reason}</p> : null}
                {e.state === "fail" && /^01\d{8,9}$/.test(e.phone) ? (
                  <p className="mt-1 text-xs text-muted">
                    <a href={`tel:${e.phone}`} className="font-semibold text-primary underline underline-offset-2">
                      전화하기
                    </a>
                  </p>
                ) : null}
                {retry ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {done ? (
                      <Badge tone="ok">문자 보냄 표시됨</Badge>
                    ) : (
                      <a href={`sms:${e.phone}?body=${encodeURIComponent(retry.body)}`} className={`${btnOutline} !py-2`} onClick={(ev) => confirmSms(ev, retry, e.phone)}>
                        문자 앱으로 보내기
                      </a>
                    )}
                    <button type="button" className="px-1 py-2 text-sm font-semibold text-muted underline underline-offset-2" disabled={busy} onClick={() => void markSms(retry.reservation, e.id, !done)}>
                      {done ? "표시 지우기" : "문자 보냈음"}
                    </button>
                  </div>
                ) : null}
              </li>
              );
            })}
          </ul>
        </div>
      </FoldPanel>

        </>
      ) : main === "check" ? (
        <>
      {view ? (
        <div className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4 sm:flex sm:flex-wrap sm:gap-2" role="group" aria-label="들어온 길로 나눠 보기">
          {channels.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={channel === c.id}
              onClick={() => setChannel(c.id)}
              className={`inline-flex min-h-10 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-1 py-2 text-xs font-semibold tabular-nums transition-colors sm:gap-1.5 sm:px-3.5 sm:text-sm ${channel === c.id ? "border-primary bg-primary text-white" : "border-secondary bg-white text-foreground hover:bg-primary/5"}`}
            >
              {c.id === "all" ? null : <i className={`size-1.5 shrink-0 rounded-full sm:size-2 ${channel === c.id ? "bg-white" : channelStyle[c.id].dot}`} />}
              {c.label} {c.count}
            </button>
          ))}
        </div>
      ) : null}

          {groups.fresh.length ? (
            <section aria-label="오늘 들어온 것" className="rounded-xl border border-primary/40 bg-primary/5 p-3">
              <h2 className="mb-2 text-base font-bold text-foreground">오늘 들어온 것 ({groups.fresh.length}건)</h2>
              {cards(groups.fresh, pendingLayout, "fresh")}
            </section>
          ) : null}

          <section aria-label="확인 대기">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-foreground">{groups.fresh.length ? "이전에 들어온 것" : "확인해 주세요"} ({groups.pending.length}건)</h2>
              <LayoutToggle label="확인할 예약 모양" value={pendingLayout} onChange={choosePendingLayout} />
            </div>
            {shownPending.length ? cards(shownPending, pendingLayout) : <p className="text-sm text-muted">{groups.fresh.length ? "이전에 들어온 문의는 없습니다." : "확인할 예약 문의가 없습니다."}</p>}
            {hiddenPending.length ? (
              <button type="button" aria-expanded={morePending} className={`${btnOutline} mt-3 w-full`} onClick={() => setMorePending((v) => !v)}>
                {morePending ? "접기" : `나머지 ${hiddenPending.length}건 더 보기${hiddenUndated ? ` (날짜 미확인 ${hiddenUndated}건 포함)` : ""}`}
              </button>
            ) : null}
              {[
                { id: "inquiry", label: `일반 문의 ${groups.inquiry.length}건 (영업시간·위치·메뉴 등)`, items: groups.inquiry, open: showInquiry, toggle: () => setShowInquiry((v) => !v) },
                { id: "etc", label: `기타 통화 ${groups.etc.length}건 (광고·거래처·저장된 연락처 등)`, items: groups.etc, open: showOther, toggle: () => setShowOther((v) => !v) },
              ]
                .filter((g) => g.items.length)
                .map((g) => (
                  <div key={g.id} className="mt-3">
                    <button type="button" aria-expanded={g.open} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-secondary px-4 py-2 text-left text-sm font-semibold text-muted hover:text-foreground" onClick={g.toggle}>
                      <span>{g.label}</span>
                      <span className="shrink-0">{g.open ? "접기" : "펼치기"}</span>
                    </button>
                    {g.id === "etc" ? (
                      <div className="mt-1 text-right">
                        <button type="button" className={`${linkBtn} text-red-700`} disabled={busy} onClick={() => void removeEtc(g.items.map((r) => r.id))}>
                          기타 통화 모두 삭제
                        </button>
                      </div>
                    ) : null}
                    {g.open ? <div className="mt-2">{cards(g.items, pendingLayout)}</div> : null}
                  </div>
                ))}
          </section>
        </>
      ) : (
        <>
      {view ? (
        <div className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4 sm:flex sm:flex-wrap sm:gap-2" role="group" aria-label="들어온 길로 나눠 보기">
          {channels.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={channel === c.id}
              onClick={() => setChannel(c.id)}
              className={`inline-flex min-h-10 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-1 py-2 text-xs font-semibold tabular-nums transition-colors sm:gap-1.5 sm:px-3.5 sm:text-sm ${channel === c.id ? "border-primary bg-primary text-white" : "border-secondary bg-white text-foreground hover:bg-primary/5"}`}
            >
              {c.id === "all" ? null : <i className={`size-1.5 shrink-0 rounded-full sm:size-2 ${channel === c.id ? "bg-white" : channelStyle[c.id].dot}`} />}
              {c.label} {c.count}
            </button>
          ))}
        </div>
      ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-xl bg-secondary/40 p-1" role="group" aria-label="보기 선택">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tab === t.id}
                  onClick={() => {
                    setTab(t.id);
                    setQuery("");
                  }}
                  className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold tabular-nums transition-colors sm:px-4 ${tab === t.id ? "bg-white text-primary shadow-sm" : "text-muted hover:text-foreground"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {tab !== "calendar" && list.length ? (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <input type="search" aria-label="이름이나 전화번호로 찾기" placeholder="이름·전화번호 찾기" className={`${inputCls} min-w-0 flex-1 sm:w-56`} value={query} onChange={(e) => setQuery(e.target.value)} />
                <LayoutToggle label="목록 모양" value={layout} onChange={chooseLayout} />
              </div>
            ) : null}
          </div>

          {tab === "upcoming" && channelWaiting ? (
            <button type="button" className={`${btnOutline} w-full`} onClick={() => { setMain("check"); setEditing(null); setTabClicks((n) => n + 1); }}>
              {`아직 확정 전인 문의 ${channelWaiting}건 보기`}
            </button>
          ) : null}

          {tab === "calendar" ? (
            <ReservationCalendar items={view.items.filter((r) => channel === "all" || channelOf(r) === channel)} allItems={view.items} busy={busy} onSeats={saveSeats} today={view.today} renderCard={(r) => card(r, "calendar")} onAdd={addOn} status={error ? <div className="mb-3"><Notice tone="error">{error}</Notice></div> : notice ? <div className="mb-3"><Notice tone="ok">{notice}</Notice></div> : null} />
          ) : found.length ? (
            cards(found, layout)
          ) : (
            <p className="rounded-xl border border-dashed border-secondary p-6 text-center text-sm text-muted">
              {query.trim() ? "찾는 예약이 없습니다." : tab === "past" ? "지난 예약이 없습니다." : "예정된 예약이 없습니다."}
            </p>
          )}
      <p className="text-xs text-muted">방문일(없으면 접수·통화한 날)이 1년 지난 예약·통화 기록은 자동으로 지워집니다.</p>

        </>
      )}

      {notice || (error && view) ? (
        <div className="fixed inset-x-0 bottom-3 z-[60] flex justify-center px-4 print:hidden">
          <div role={error ? "alert" : "status"} className={`flex w-full max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg ${error ? "border-red-300 bg-red-50 text-red-800" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}>
            <span className="min-w-0 flex-1 break-words">{error || notice}</span>
            <button
              type="button"
              aria-label="알림 닫기"
              className="min-h-9 min-w-9 shrink-0 text-lg"
              onClick={() => {
                setError("");
                setNotice("");
              }}
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 접힌 예약 한 줄. 급히 볼 표시만 보여 주고, 누르면 카드 전체가 아래에 펼쳐진다. */
function ReservationRow({ r, today, nowLocal, allItems, onClose, children }: { r: Reservation; today: string; nowLocal: string; allItems: Reservation[]; onClose: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const remind = nowLocal ? remindInfo(r, nowLocal) : null;
  const tone = r.status === "confirmed" ? "ok" : r.status === "pending" ? "warn" : "neutral";
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        className={`flex w-full min-w-0 items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-left ${channelStyle[channelOf(r)].stripe} ${r.date === today ? "border-primary" : "border-secondary"}`}
        onClick={() => {
          if (open) onClose();
          setOpen(!open);
        }}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-xs font-semibold text-muted">{r.date ? when({ date: r.date, time: "" }) : "날짜 미확인"}</span>
            <b className="text-base text-foreground">{r.time || "--:--"}</b>
            <b className="text-base text-foreground">{r.people ? `${r.people}명` : "인원 미확인"}</b>
            <span className="break-words text-sm font-bold text-foreground">{r.name || "이름 미확인"}</span>
          </span>
          {r.status === "pending" ? (
            <span className="block text-xs tabular-nums text-muted">
              {receivedStamp(r)} · {r.phone || "번호 없음"}
            </span>
          ) : null}
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            {r.status !== "confirmed" ? <Badge tone={tone}>{STATUS_LABEL[r.status]}</Badge> : null}
            <ChannelBadge r={r} />
            {unseenFollowUps(r).length ? <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">업데이트</span> : null}
            {callGroup(r) === "check" ? <Badge tone="warn">내용 확인 필요</Badge> : null}
            {sameDayDuplicates(allItems, r).length ? <Badge tone="warn">중복 의심</Badge> : null}
            {depositUnpaid(r) && r.status !== "cancelled" ? <Badge tone="warn">예약금 미입금</Badge> : null}
            {remind && (remind.tone === "warn" || remind.tone === "need") ? <span className={`rounded-lg border px-2 py-0.5 text-xs font-semibold ${remindStyle[remind.tone]}`}>{remind.text}</span> : null}
          </span>
        </span>
        <span aria-hidden className="shrink-0 text-muted">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open ? <ul className="mt-1">{children}</ul> : null}
    </li>
  );
}

function LayoutToggle({ label, value, onChange }: { label: string; value: Layout; onChange: (v: Layout) => void }) {
  return (
    <div className="flex shrink-0 gap-1 rounded-xl bg-secondary/40 p-1" role="group" aria-label={label}>
      {(["grid", "list"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          aria-label={v === "grid" ? "펼쳐 보기" : "접어 보기"}
          title={v === "grid" ? "펼쳐 보기" : "접어 보기"}
          onClick={() => onChange(v)}
          className={`rounded-lg p-2 ${value === v ? "bg-white text-primary shadow-sm" : "text-muted hover:text-foreground"}`}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={v === "grid" ? "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" : "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"} />
          </svg>
        </button>
      ))}
    </div>
  );
}

const linkBtn = "min-h-9 text-[13px] sm:text-sm font-semibold underline-offset-2 hover:underline disabled:opacity-50";

function ChannelBadge({ r }: { r: Reservation }) {
  const c = channelOf(r);
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${channelStyle[c].badge}`}>{CHANNEL_LABEL[c]}</span>;
}

function L({ id, children }: { id: string; children: ReactNode }) {
  return (
    <label htmlFor={id} className="block text-xs font-semibold text-muted">
      {children}
    </label>
  );
}

function ReservationForm({ fields, missing, onChange }: { fields: ReservationFields; missing: MissingField[]; onChange: (f: ReservationFields) => void }) {
  const set = <K extends keyof ReservationFields>(k: K, v: ReservationFields[K]) => onChange({ ...fields, [k]: v });
  const hint = (k: MissingField) => (missing.includes(k) ? <span className="ml-1 text-xs font-normal text-amber-700">확인 필요</span> : null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <L id="rf-date">날짜{hint("date")}</L>
        <input id="rf-date" type="date" className={inputCls} value={fields.date} onChange={(e) => set("date", e.target.value)} />
      </div>
      <div className="space-y-1">
        <L id="rf-time">시간{hint("time")}</L>
        <input id="rf-time" type="time" className={inputCls} value={fields.time} onChange={(e) => set("time", e.target.value)} />
      </div>
      <div className="space-y-1">
        <L id="rf-people">인원(명){hint("people")}</L>
        <input id="rf-people" type="number" inputMode="numeric" min={0} max={300} className={inputCls} value={fields.people || ""} onChange={(e) => set("people", Number(e.target.value) || 0)} />
      </div>
      <div className="space-y-1">
        <L id="rf-name">이름{hint("name")}</L>
        <input id="rf-name" className={inputCls} maxLength={30} value={fields.name} onChange={(e) => set("name", e.target.value)} />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <L id="rf-phone">연락처{hint("phone")}</L>
        <input id="rf-phone" type="tel" inputMode="tel" className={inputCls} maxLength={20} placeholder="010-0000-0000" value={fields.phone} onChange={(e) => set("phone", e.target.value)} />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <L id="rf-note">요청사항·메모</L>
        <textarea id="rf-note" className={`${inputCls} min-h-20`} maxLength={500} value={fields.note} onChange={(e) => set("note", e.target.value)} />
      </div>
    </div>
  );
}

const remindStyle = {
  need: "border-red-200 bg-red-50 text-red-700",
  warn: "border-amber-300 bg-amber-50 text-amber-800",
  ready: "border-emerald-200 bg-emerald-50 text-emerald-800",
  done: "border-secondary bg-secondary/30 text-muted",
  info: "border-secondary bg-white text-muted",
} as const;

function ReservationCard(props: {
  r: Reservation;
  today: string;
  nowLocal: string;
  notices: NoticeEntry[];
  busy: boolean;
  editing: { id: string; fields: ReservationFields } | null;
  onEdit: () => void;
  onEditChange: (f: ReservationFields) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onApp: (action: "confirm" | "cancel") => void;
  onNotify: () => void;
  depositHint: DepositHint | null;
  onDeposit: (c: DepositChange) => void;
  onDepositNotice: (() => void) | null;
  allItems: Reservation[];
  onSeats: (seats: string[]) => Promise<boolean>;
  onVisitLink: () => void;
  onFollowUp: (followUpId: string, apply: boolean) => void;
}) {
  const { r, today, busy, editing } = props;
  const [showRaw, setShowRaw] = useState(false);
  const canConfirm = confirmable(r);
  // 내용을 못 적은 통화는 빈 칸만 큰 머리띠를 빼고, 전화하기를 앞에 둔다.
  const blank = callGroup(r) === "check";
  const tone = r.status === "confirmed" ? "ok" : r.status === "pending" ? "warn" : "neutral";
  const band = r.status === "confirmed" ? "bg-emerald-50" : r.status === "pending" ? "bg-amber-50" : "bg-secondary/40";
  const dayTag = r.date === today ? "오늘" : r.date && r.date === new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) ? "내일" : "";
  const sendable = canConfirm && r.date >= today;
  // 통화·직접 입력 예약의 손님 안내: 휴대전화 번호가 있고 아직 이 내용으로 보내지 않았을 때
  const confirmSent = r.confirmSentKey === noticeKey(r);
  const canNotify = r.source !== "app" && r.status !== "cancelled" && sendable && isMobile(r.phone) && !confirmSent;
  const sentText = confirmSent ? "확정 안내 보냄" : "";
  const remind = props.nowLocal ? remindInfo(r, props.nowLocal) : null;
  const sent = props.notices.map((n) => (
    <p key={n.id} className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${remindStyle[n.state === "ok" ? "ready" : n.state === "fail" ? "need" : "info"]}`}>
      {NOTICE_KIND_LABEL[n.kind]} {NOTICE_STATE_LABEL[n.state]}
    </p>
  ));
  const remindLine =
    remind || sent.length ? (
      <>
        {remind ? <p className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${remindStyle[remind.tone]}`}>{remind.text}</p> : null}
        {sent}
      </>
    ) : null;
  // 알림톡이 닿지 않을 때: 이 기기의 문자 앱을 번호와 안내 글이 채워진 상태로 연다. 전송은 사장님이 누른다.
  const smsFailed = props.notices.some((n) => n.state === "fail");
  const smsLink =
    r.status === "confirmed" && sendable && isMobile(r.phone) ? (
      <a
        href={`sms:${r.phone.replace(/\D/g, "")}?body=${encodeURIComponent(noticeText(smsKind(r.date, today), r))}`}
        className={smsFailed ? `${btnOutline} !border-red-300 !py-2 !text-red-700` : `${linkBtn} inline-flex items-center text-primary`}
      >
        {smsFailed ? "문자 앱으로 다시 안내" : "문자 앱으로 안내"}
      </a>
    ) : null;
  const actions = r.source === "app" ? (
    <div className="mt-auto pt-3">
      {r.status === "pending" && sendable ? (
        <button type="button" className={`${btnPrimary} mb-2 w-full`} disabled={busy} onClick={() => props.onApp("confirm")}>
          확정하고 안내 보내기
        </button>
      ) : null}
      {r.status === "pending" && !sendable ? <p className="mb-1 text-xs text-amber-700">{canConfirm ? "방문 날짜가 지났습니다." : "날짜·시간·인원이 빠져 있어 앱에서 확인해 주세요."}</p> : null}
      <div className={`flex flex-wrap items-center gap-x-2.5 sm:gap-x-4 border-t border-secondary pt-1 sm:pt-2`}>
        {r.status !== "cancelled" ? (
          <button type="button" className={`${linkBtn} text-foreground`} disabled={busy} onClick={() => props.onApp("cancel")}>
            {r.status === "pending" ? "문의 취소" : "예약 취소"}
          </button>
        ) : null}
        {smsLink}
        <span className={`text-xs text-muted ml-auto`}>수정·삭제는 앱에서</span>
      </div>
    </div>
  ) : editing ? (
        <div className="mt-3 space-y-3 rounded-lg bg-secondary/30 p-3">
          <ReservationForm fields={editing.fields} missing={[]} onChange={props.onEditChange} />
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={props.onSaveEdit}>
              저장
            </button>
            <button type="button" className={btnOutline} disabled={busy} onClick={props.onCancelEdit}>
              취소
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-auto pt-2 sm:pt-3">
          {blank && r.phone ? (
            <a href={`tel:${r.phone.replace(/\D/g, "")}`} className={`${btnPrimary} mb-2 block w-full text-center`}>
              전화하기
            </a>
          ) : null}
          {r.status === "pending" ? (
            <button type="button" className={`${blank && r.phone ? btnOutline : btnPrimary} mb-2 w-full`} disabled={busy} onClick={canNotify ? props.onNotify : canConfirm ? props.onConfirm : props.onEdit}>
              {canNotify ? "확정하고 안내 보내기" : canConfirm ? "확정" : "채우고 확정하기"}
            </button>
          ) : null}
          <div className={`flex flex-wrap items-center gap-x-2.5 sm:gap-x-4 border-t border-secondary pt-1 sm:pt-2`}>
            {r.status === "pending" && canNotify ? (
              <button type="button" className={`${linkBtn} text-primary`} disabled={busy} onClick={props.onConfirm}>
                안내 없이 확정
              </button>
            ) : null}
            {r.status === "confirmed" && canNotify ? (
              <button type="button" className={`${linkBtn} text-primary`} disabled={busy} onClick={props.onNotify}>
                확정 안내 보내기
              </button>
            ) : null}
            {smsLink}
            {sentText ? <span className="text-xs text-muted">{sentText}</span> : null}
            {r.status === "cancelled" && canConfirm ? (
              <button type="button" className={`${linkBtn} text-primary`} disabled={busy} onClick={props.onConfirm}>
                다시 확정
              </button>
            ) : null}
            {r.status !== "pending" || canConfirm ? (
              <button type="button" className={`${linkBtn} text-primary`} disabled={busy} onClick={props.onEdit}>
                수정
              </button>
            ) : null}
            {r.status !== "cancelled" ? (
              <button type="button" className={`${linkBtn} text-foreground`} disabled={busy} onClick={props.onCancel}>
                {r.status === "pending" ? "문의 취소" : "예약 취소"}
              </button>
            ) : null}
            <button type="button" className={`${linkBtn} text-red-700`} disabled={busy} onClick={props.onRemove}>
              삭제
            </button>
            {r.raw ? (
              <button type="button" aria-expanded={showRaw} className={`${linkBtn} ml-auto text-muted`} onClick={() => setShowRaw((v) => !v)}>
                {showRaw ? "요약 접기" : "통화 요약"}
              </button>
            ) : null}
          </div>
        </div>
      );
  const depositBox = needsDeposit(r) ? <DepositBox r={r} hint={props.depositHint} busy={busy} onSave={props.onDeposit} onNotice={props.onDepositNotice} /> : null;
  const isUpdated = unseenFollowUps(r).length > 0;
  const updatedBadge = isUpdated ? <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">업데이트</span> : null;
  const followUpBox = isUpdated ? <FollowUpBox r={r} busy={busy} onResolve={props.onFollowUp} /> : null;
  // 다가오는 예약에만 자리를 정한다. 이미 적어 둔 자리는 지난 예약에도 보여 준다.
  const canSeat = r.status !== "cancelled" && !!r.time && !!r.date && r.date >= today;
  const seatBox = canSeat || r.seats ? <SeatPicker r={r} items={props.allItems} busy={busy} canEdit={canSeat} onSave={props.onSeats} /> : null;
  const visitBox = <VisitBox r={r} today={today} busy={busy} onMake={props.onVisitLink} />;
  const dups = sameDayDuplicates(props.allItems, r);
  const dupLine = dups.length ? (
    <p className="mt-2 w-full rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-800">
      중복 의심: 같은 번호 예약이 {dups.map((d) => `${d.time || "시간 미확인"} ${d.people ? `${d.people}명` : ""}`.trim()).join(", ")}에도 있습니다. 확인하고 하나를 취소해 주세요.
    </p>
  ) : null;
  const rawText = showRaw && r.raw ? <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-3 text-xs leading-relaxed text-foreground">{r.raw}</pre> : null;

  return (
    <li className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white ${channelStyle[channelOf(r)].stripe} ${dayTag === "오늘" ? "border-primary" : "border-secondary"} ${r.status === "cancelled" ? "opacity-70" : ""} ${editing ? "col-span-full" : ""}`}>
      {blank ? null : (
      <div className={`flex items-center justify-between gap-3 px-3 py-2 sm:items-end sm:px-4 sm:py-3 ${band}`}>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 sm:block">
          <p className="text-xs font-semibold text-muted">
            {r.date ? when({ date: r.date, time: "" }) : "날짜 미확인"}
            {dayTag ? <b className="ml-1.5 text-primary">{dayTag}</b> : null}
          </p>
          <p className="text-lg font-bold leading-tight tabular-nums text-foreground sm:text-2xl">{r.time || <span className="text-sm text-amber-700 sm:text-base">시간 미확인</span>}</p>
        </div>
        <p className="shrink-0 text-lg font-bold leading-tight tabular-nums text-foreground sm:text-2xl">{r.people ? `${r.people}명` : <span className="text-sm text-amber-700 sm:text-base">인원 미확인</span>}</p>
      </div>
      )}
      <div className="flex flex-1 flex-col px-3 py-2.5 sm:px-4 sm:py-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="break-words text-base font-bold text-foreground">{r.name || "이름 미확인"}</span>
          {r.phone ? (
            <a href={`tel:${r.phone.replace(/\D/g, "")}`} className="text-sm tabular-nums text-primary underline underline-offset-2">
              {r.phone}
            </a>
          ) : (
            <span className="text-xs text-amber-700">연락처 미확인</span>
          )}
        </p>
        {r.note ? <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-muted sm:line-clamp-none sm:text-sm">{r.note}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <ChannelBadge r={r} />
          {updatedBadge}
          {r.status !== "confirmed" ? <Badge tone={tone}>{STATUS_LABEL[r.status]}</Badge> : null}
          {callGroup(r) === "check" ? <Badge tone="warn">내용 확인 필요</Badge> : null}
          {remindLine}
        </div>
        {followUpBox}
        {dupLine}
        {seatBox}
        {visitBox}
        {depositBox}

      {actions}
      {rawText}
      </div>
    </li>
  );
}
