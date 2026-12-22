"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { DAYS } from "@/lib/contract/defaults";
import { isHm, shiftCells, sameShift, shiftText, type DayCell, type ShiftPreset, type WeekCells } from "@/lib/contract/weekly";
import { Notice, Panel, btnOutline, btnPrimary, inputCls } from "./ui";

type Employee = { id: string; name: string; contract: string[] };
type View = { week: string; dates: string[]; prevWeek: string; nextWeek: string; employees: Employee[]; cells: WeekCells; presets: ShiftPreset[]; updatedAt: string };

const UNSET = "";
const OFF = "off";
const keyOf = (c: DayCell | undefined): string => (!c ? UNSET : c.t === "off" ? OFF : `${c.s}-${c.e}`);
const cellOf = (k: string): DayCell | undefined => (k === UNSET ? undefined : k === OFF ? { t: "off" } : { t: "work", s: k.slice(0, 5), e: k.slice(6) });
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}`;
const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/** 주간 근무표: 직원별·요일별로 근무 시간 또는 휴무를 정한다. 정한 날은 계약서 요일별 근무표보다 우선해 지각·결근 판단에 쓰인다. */
export function WeeklySchedule({ initialWeek }: { initialWeek?: string }) {
  const [week, setWeek] = useState(initialWeek && /^\d{4}-\d{2}-\d{2}$/.test(initialWeek) ? initialWeek : "");
  const [view, setView] = useState<View | null>(null);
  const [cells, setCells] = useState<WeekCells>({});
  const [presets, setPresets] = useState<ShiftPreset[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [add, setAdd] = useState({ s: "", e: "" });
  const [today] = useState(todayKst);

  const load = useCallback(async (w: string) => {
    setNotice(null);
    const r = await adminApi<View>(`/api/admin/clock/schedule${w ? `?week=${w}` : ""}`);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setView(r);
    setCells(r.cells);
    setPresets(r.presets);
    setDirty(false);
    setWeek(r.week);
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load(week));
    // 주를 바꿀 때만 다시 불러온다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function go(w: string) {
    if (dirty && !window.confirm("저장하지 않은 변경이 있습니다. 버리고 이동할까요?")) return;
    void load(w);
  }

  function setCell(id: string, date: string, k: string) {
    setCells((cur) => {
      const byDate = { ...(cur[id] ?? {}) };
      const c = cellOf(k);
      if (c) byDate[date] = c;
      else delete byDate[date];
      const next = { ...cur, [id]: byDate };
      if (!Object.keys(byDate).length) delete next[id];
      return next;
    });
    setDirty(true);
  }

  async function save() {
    if (!view) return;
    setBusy(true);
    const r = await adminApi<View>("/api/admin/clock/schedule", { method: "PUT", body: { week: view.week, cells, presets } });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setView(r);
    setCells(r.cells);
    setPresets(r.presets);
    setDirty(false);
    setNotice({ tone: "ok", text: "이 주의 근무표를 저장했습니다. 정한 날은 지각·결근 판단에 바로 쓰입니다." });
  }

  async function copyPrev() {
    if (!view) return;
    const r = await adminApi<View>(`/api/admin/clock/schedule?week=${view.prevWeek}`);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    if (!Object.keys(r.cells).length) return setNotice({ tone: "error", text: "지난주에 저장한 근무표가 없습니다." });
    setCells(shiftCells(r.cells, 7));
    setPresets((cur) => [...cur, ...r.presets.filter((p) => !cur.some((x) => sameShift(x, p)))]);
    setDirty(true);
    setNotice({ tone: "ok", text: "지난주 근무표를 가져왔습니다. 확인하고 '저장'을 눌러 주세요." });
  }

  function clearAll() {
    if (!window.confirm("이 주에 정한 근무표를 모두 비울까요? (저장하기 전에는 바뀌지 않습니다)")) return;
    setCells({});
    setDirty(true);
  }

  function addPreset() {
    if (!isHm(add.s) || !isHm(add.e) || add.s >= add.e) return setNotice({ tone: "error", text: "근무 시간대의 시작과 종료를 입력해 주세요. 시작이 종료보다 빨라야 합니다." });
    const p = { s: add.s, e: add.e };
    if (!presets.some((x) => sameShift(x, p))) setPresets((cur) => [...cur, p]);
    setAdd({ s: "", e: "" });
    setNotice(null);
  }

  // 칸에 이미 들어 있는 근무 시간대가 후보에 없더라도 선택지에서 사라지지 않게 한다.
  const options = useMemo(() => {
    const all = [...presets];
    for (const byDate of Object.values(cells)) for (const c of Object.values(byDate)) if (c.t === "work" && !all.some((x) => sameShift(x, { s: c.s, e: c.e }))) all.push({ s: c.s, e: c.e });
    return all;
  }, [presets, cells]);

  const range = view ? `${md(view.dates[0])} ~ ${md(view.dates[6])}` : "";
  const filled = Object.values(cells).reduce((a, b) => a + Object.keys(b).length, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">주간 근무표</h1>
          <p className="mt-1 text-sm text-muted">이번 주만 다르게 짤 때 쓰세요. 정한 날은 계약서의 요일별 근무표보다 우선하고, 비워 둔 날은 계약서 기준입니다.</p>
        </div>
        <Link href="/admin/clock" className={btnOutline}>
          ← 출퇴근 관리
        </Link>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <Panel
        title={view ? `${range} 근무표` : "근무표"}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnOutline} onClick={() => view && go(view.prevWeek)} disabled={!view}>
              ← 이전 주
            </button>
            <button type="button" className={btnOutline} onClick={() => go(todayKst())}>
              이번 주
            </button>
            <button type="button" className={btnOutline} onClick={() => view && go(view.nextWeek)} disabled={!view}>
              다음 주 →
            </button>
          </div>
        }
      >
        {!view ? (
          <p className="text-sm text-muted">불러오는 중입니다...</p>
        ) : view.employees.length === 0 ? (
          <p className="text-sm text-muted">확정된 계약의 직원이 없습니다.</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-muted sm:hidden">표가 넓어서 옆으로 밀면 요일을 모두 볼 수 있습니다.</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-secondary text-left text-muted">
                    <th scope="col" className="w-28 py-2 pr-3 font-semibold">
                      이름
                    </th>
                    {view.dates.map((d, i) => (
                      <th key={d} scope="col" className={`px-1.5 py-2 text-center font-semibold ${d === today ? "text-primary" : ""}`}>
                        <span className={i === 6 ? "text-red-700" : i === 5 ? "text-blue-800" : ""}>{DAYS[i]}</span>
                        <span className="block text-xs font-normal tabular-nums">{md(d)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.employees.map((e) => (
                    <tr key={e.id} className="border-b border-secondary/70 align-top">
                      <th scope="row" className="py-2 pr-3 text-left font-bold text-foreground">
                        <Link href={`/admin/clock/sheet?id=${e.id}`} className="underline-offset-2 hover:underline">
                          {e.name}
                        </Link>
                      </th>
                      {view.dates.map((d, i) => {
                        const c = cells[e.id]?.[d];
                        const k = keyOf(c);
                        return (
                          <td key={d} className={`px-1 py-1.5 ${d === today ? "bg-secondary/30" : ""}`}>
                            <select
                              id={`cell-${e.id}-${d}`}
                              aria-label={`${e.name} ${md(d)} ${DAYS[i]}요일 근무`}
                              className={`${inputCls} px-1.5 py-1.5 text-xs ${c?.t === "off" ? "text-muted" : ""} ${c ? "font-semibold" : ""}`}
                              value={k}
                              onChange={(ev) => setCell(e.id, d, ev.target.value)}
                            >
                              <option value={UNSET}>미지정</option>
                              <option value={OFF}>휴무</option>
                              {options.map((p) => (
                                <option key={`${p.s}-${p.e}`} value={`${p.s}-${p.e}`}>
                                  {shiftText({ t: "work", ...p })}
                                </option>
                              ))}
                            </select>
                            {!c ? <span className="mt-0.5 block text-center text-[11px] leading-tight text-muted">계약 {e.contract[i]}</span> : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className={btnPrimary} onClick={save} disabled={busy || !dirty}>
                {busy ? "저장 중..." : "저장"}
              </button>
              <button type="button" className={btnOutline} onClick={copyPrev} disabled={busy}>
                지난주 복사
              </button>
              <button type="button" className={btnOutline} onClick={clearAll} disabled={busy || filled === 0}>
                이 주 비우기
              </button>
              {dirty ? <span className="text-sm font-semibold text-red-700">저장하지 않은 변경이 있습니다</span> : null}
            </div>
          </>
        )}
      </Panel>

      <Panel title="근무 시간대 추가">
        <p className="mb-3 text-sm text-muted">표의 선택 목록에 없는 근무 시간(예: 마감조 12:00~20:00)을 추가합니다. 한 번 칸에 쓰면 저장되어 다음 주에도 목록에 나옵니다.</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label htmlFor="preset-s" className="block text-sm font-semibold text-foreground">
              시작
            </label>
            <input id="preset-s" type="time" className={inputCls} value={add.s} onChange={(e) => setAdd({ ...add, s: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="preset-e" className="block text-sm font-semibold text-foreground">
              종료
            </label>
            <input id="preset-e" type="time" className={inputCls} value={add.e} onChange={(e) => setAdd({ ...add, e: e.target.value })} />
          </div>
          <button type="button" className={btnOutline} onClick={addPreset}>
            추가
          </button>
        </div>
        <p className="mt-3 text-xs text-muted">
          지각은 정한 근무의 시작 시각보다 5분을 넘겨 늦은 첫 출근입니다. 이 표에서 정한 근무 시간(휴게시간 제외)이 그날의 약정 근무시간이 되고, 휴무로 정한 날은 결근 후보에서 빠집니다.
        </p>
      </Panel>
    </div>
  );
}
