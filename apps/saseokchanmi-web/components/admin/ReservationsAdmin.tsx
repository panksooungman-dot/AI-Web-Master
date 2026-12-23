"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import {
  dowLabel,
  parseReservationText,
  STATUS_LABEL,
  type MissingField,
  type Reservation,
  type ReservationFields,
  type ReservationStatus,
} from "@/lib/contract/reservation";
import { CONTACT, SITE_URL } from "@/lib/site-config";
import { cardGrid, ReservationCalendar } from "./ReservationCalendar";
import { Badge, btnDanger, btnOutline, btnPrimary, FoldPanel, inputCls, Notice, Panel } from "./ui";

type View = { today: string; items: Reservation[]; counts: { pending: number; today: number; tomorrow: number } };
type Draft = { fields: ReservationFields; missing: MissingField[]; raw: string; source: "paste" | "manual" };
// 같은 예약이 달력과 목록에 함께 보이므로, 어느 쪽에서 고치는지(place)도 기억한다.
type Place = "list" | "calendar";
type Editing = { id: string; place: Place; fields: ReservationFields } | null;

const FIELD_LABEL: Record<MissingField, string> = { date: "날짜", time: "시간", people: "인원", name: "이름", phone: "연락처" };
const emptyFields = (): ReservationFields => ({ name: "", phone: "", date: "", time: "", people: 0, note: "" });
const when = (r: { date: string; time: string }) => (r.date ? `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8))}(${dowLabel(r.date)})${r.time ? ` ${r.time}` : ""}` : "날짜 미확인");
const confirmable = (f: ReservationFields) => Boolean(f.date && f.time && f.people > 0);

/** 예약 관리: 통화 요약을 붙여넣으면 예약 항목으로 정리해 주고, 사장님이 확인한 뒤 저장한다. 폰에서 자동으로 받은 요약은 "확인 대기"로 쌓인다. */
export function ReservationsAdmin() {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [raw, setRaw] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await adminApi<View>("/api/admin/reservations");
    if (r.ok) {
      setView({ today: r.today, items: r.items, counts: r.counts });
      setError("");
    } else setError(r.error);
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const groups = useMemo(() => {
    const items = view?.items ?? [];
    const today = view?.today ?? "";
    return {
      pending: items.filter((r) => r.status === "pending"),
      upcoming: items.filter((r) => r.status === "confirmed" && r.date >= today),
      past: items.filter((r) => r.status === "cancelled" || (r.status === "confirmed" && r.date < today)).reverse(),
    };
  }, [view]);

  function parse() {
    const today = toKstLocal(new Date().toISOString()).slice(0, 10);
    const { missing, ...fields } = parseReservationText(raw, today, { ignorePhones: [CONTACT.phone] });
    setNotice("");
    setDraft({ fields, missing, raw, source: "paste" });
  }

  async function run(job: () => ReturnType<typeof adminApi>, okText: string): Promise<boolean> {
    setBusy(true);
    setError("");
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
    }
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

  const card = (r: Reservation, place: Place) => (
    <ReservationCard
      key={r.id}
      r={r}
      today={view?.today ?? ""}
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
      onCancel={() => void setStatus(r, "cancelled", "예약을 취소했습니다.")}
      onRemove={() => void remove(r)}
    />
  );

  const listCard = (r: Reservation) => card(r, "list");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">예약</h1>
        <p className="mt-1 text-sm text-muted">전화로 받은 예약을 통화 요약으로 정리합니다. 정리된 내용은 꼭 확인한 뒤 저장해 주세요.</p>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      {view ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground">
          <span>
            확인 대기 <b className={view.counts.pending ? "text-amber-700" : ""}>{view.counts.pending}건</b>
          </span>
          <span>
            오늘 예약 <b>{view.counts.today}건</b>
          </span>
          <span>
            내일 예약 <b>{view.counts.tomorrow}건</b>
          </span>
        </p>
      ) : null}

      <Panel title="통화 요약으로 예약 추가">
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

      {view ? (
        <>
          <Panel title={`확인 대기 ${groups.pending.length}건`}>
            {groups.pending.length === 0 ? <p className="text-sm text-muted">확인할 예약 문의가 없습니다.</p> : <ul className={cardGrid}>{groups.pending.map(listCard)}</ul>}
          </Panel>

          <ReservationCalendar items={view.items} today={view.today} renderCard={(r) => card(r, "calendar")} />

          <Panel title={`예정된 예약 ${groups.upcoming.length}건`}>
            {groups.upcoming.length === 0 ? (
              <p className="text-sm text-muted">확정된 예약이 없습니다.</p>
            ) : (
              <ul className={cardGrid}>{groups.upcoming.map(listCard)}</ul>
            )}
          </Panel>

          {groups.past.length ? (
            <FoldPanel title={`지난 예약·취소 ${groups.past.length}건`}>
              <ul className={cardGrid}>{groups.past.map(listCard)}</ul>
            </FoldPanel>
          ) : null}
        </>
      ) : error ? null : (
        <p className="text-sm text-muted">불러오는 중입니다...</p>
      )}

      <FoldPanel title="통화 녹음 자동 정리 (폰 연결)">
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>통화가 끝나면 폰의 자동화 앱이 녹음 파일을 보내고, 글로 바꿔 예약 항목으로 정리한 뒤 &quot;확인 대기&quot;에 올립니다. 잘못 들을 수 있으니 확인한 뒤 확정해 주세요.</p>
          <dl className="space-y-1 rounded-lg bg-secondary/30 p-3 text-xs">
            <div>
              <dt className="inline font-semibold">주소(POST): </dt>
              <dd className="inline break-all">{SITE_URL}/api/reservations/call?name=녹음파일이름&amp;number=상대번호</dd>
            </div>
            <div>
              <dt className="inline font-semibold">헤더: </dt>
              <dd className="inline">Authorization: Bearer (입금 문자 받기에 쓰는 것과 같은 비밀 키)</dd>
            </div>
            <div>
              <dt className="inline font-semibold">본문: </dt>
              <dd className="inline">녹음 파일 그대로(m4a 등, 4MB 이하)</dd>
            </div>
          </dl>
          <p>긴 통화도 놓치지 않으려면, 녹음을 보내는 동작 <b>앞에</b> 본문 없이 같은 주소에 <span className="break-all">?log=1&amp;name=녹음파일이름</span> 을 보내는 동작을 하나 더 넣으세요. 통화 시각과 번호가 먼저 남습니다.</p>
          <p>저장 안 된 번호의 통화만 글로 바꿉니다. 연락처에 저장된 사람의 통화는 이름과 시각만 남깁니다.</p>
          <p className="text-xs text-muted">서버 설정에 OPENAI_API_KEY를 넣어야 내용을 글로 바꿉니다(사용료가 듭니다). 넣기 전에는 통화 시각과 번호만 남습니다. 키를 넣으면 녹음이 OpenAI로 전송되므로 손님 안내가 필요합니다. 녹음 파일은 이 서버에 저장하지 않습니다.</p>
        </div>
      </FoldPanel>

      <FoldPanel title="통화 요약 글 자동으로 보내기">
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>통화가 끝난 뒤 폰의 자동화 앱(MacroDroid 등)이 통화 요약을 이 서버로 보내면, 자동으로 정리되어 위 &quot;확인 대기&quot;에 쌓이고 알림이 옵니다. 입금 문자를 받을 때 쓰는 것과 같은 방식입니다.</p>
          <dl className="space-y-1 rounded-lg bg-secondary/30 p-3 text-xs">
            <div>
              <dt className="inline font-semibold">주소(POST): </dt>
              <dd className="inline break-all">{SITE_URL}/api/reservations/ingest</dd>
            </div>
            <div>
              <dt className="inline font-semibold">헤더: </dt>
              <dd className="inline">Authorization: Bearer (입금 문자 받기에 쓰는 것과 같은 비밀 키)</dd>
            </div>
            <div>
              <dt className="inline font-semibold">본문: </dt>
              <dd className="inline">통화 요약 글 그대로(text/plain)</dd>
            </div>
          </dl>
          <p className="text-xs text-muted">예약 전용 키를 따로 쓰려면 서버 설정에 RESERVATION_INGEST_SECRET(16자 이상)을 추가하세요. 갤럭시 통화 요약을 자동화 앱이 읽어 갈 수 있는지는 기종과 버전에 따라 달라서, 안 되면 요약을 복사해 보내는 방식으로 쓰세요.</p>
        </div>
      </FoldPanel>
    </div>
  );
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

function ReservationCard(props: {
  r: Reservation;
  today: string;
  busy: boolean;
  editing: { id: string; fields: ReservationFields } | null;
  onEdit: () => void;
  onEditChange: (f: ReservationFields) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const { r, today, busy, editing } = props;
  const [showRaw, setShowRaw] = useState(false);
  const canConfirm = confirmable(r);
  const tone = r.status === "confirmed" ? "ok" : r.status === "pending" ? "warn" : "neutral";
  const band = r.status === "confirmed" ? "bg-emerald-50" : r.status === "pending" ? "bg-amber-50" : "bg-secondary/40";
  return (
    <li className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-secondary bg-white shadow-sm ${r.status === "cancelled" ? "opacity-70" : ""} ${editing ? "col-span-full" : ""}`}>
      <div className={`flex items-start justify-between gap-3 px-4 py-3 ${band}`}>
        <div>
          <p className="text-xs font-semibold text-muted">{r.date ? when({ date: r.date, time: "" }) : "날짜 미확인"}</p>
          <p className="text-2xl font-bold leading-tight tabular-nums text-foreground">{r.time || <span className="text-base text-amber-700">시간 미확인</span>}</p>
        </div>
        <p className="text-right text-2xl font-bold leading-tight tabular-nums text-foreground">
          <span className="block text-xs font-semibold text-muted">인원</span>
          {r.people ? `${r.people}명` : <span className="text-base text-amber-700">미확인</span>}
        </p>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={tone}>{STATUS_LABEL[r.status]}</Badge>
          {r.date === today ? <Badge>오늘</Badge> : null}
          {r.source === "phone" ? <Badge>폰에서 받음</Badge> : null}
        </div>
        <p className="mt-2 break-words text-base font-bold text-foreground">{r.name || "이름 미확인"}</p>
        {r.phone ? (
          <a href={`tel:${r.phone.replace(/\D/g, "")}`} className="self-start text-sm tabular-nums text-primary underline underline-offset-2">
            {r.phone}
          </a>
        ) : (
          <p className="text-xs text-amber-700">연락처 미확인</p>
        )}
        {r.note ? <p className="mt-2 break-words text-sm leading-relaxed text-muted">{r.note}</p> : null}

      {editing ? (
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
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 [&>button]:whitespace-nowrap [&>button]:px-3">
          {r.status === "pending" ? (
            canConfirm ? (
              <button type="button" className={btnPrimary} disabled={busy} onClick={props.onConfirm}>
                확정
              </button>
            ) : (
              <button type="button" className={btnPrimary} disabled={busy} onClick={props.onEdit}>
                채우고 확정하기
              </button>
            )
          ) : null}
          {r.status === "cancelled" && canConfirm ? (
            <button type="button" className={btnOutline} disabled={busy} onClick={props.onConfirm}>
              다시 확정
            </button>
          ) : null}
          {r.status !== "pending" || canConfirm ? (
            <button type="button" className={btnOutline} disabled={busy} onClick={props.onEdit}>
              수정
            </button>
          ) : null}
          {r.status !== "cancelled" ? (
            <button type="button" className={btnOutline} disabled={busy} onClick={props.onCancel}>
              {r.status === "pending" ? "문의 취소" : "예약 취소"}
            </button>
          ) : null}
          <button type="button" className={btnDanger} disabled={busy} onClick={props.onRemove}>
            삭제
          </button>
          {r.raw ? (
            <button type="button" aria-expanded={showRaw} className="ml-auto text-xs font-semibold text-primary underline underline-offset-2" onClick={() => setShowRaw((v) => !v)}>
              {showRaw ? "통화 요약 접기" : "통화 요약 보기"}
            </button>
          ) : null}
        </div>
      )}
      {showRaw && r.raw ? <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-3 text-xs leading-relaxed text-foreground">{r.raw}</pre> : null}
      </div>
    </li>
  );
}
