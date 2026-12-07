/**
 * 급여 화면 맨 위의 "이번 달 확인할 것". 직원별 사실(확정 여부, 확인 필요 건수, 결근 후보, 지급 여부 등)만 받아
 * 사업주가 지금 해야 할 일을 중요한 순서로 정리한다. 계산은 하지 않는 순수 함수.
 */
export interface CheckFacts {
  id: string;
  name: string;
  status: "confirmed" | "draft";
  /** 미확정 직원의 확인 필요 건수(퇴근 기록 누락 등) */
  blocking: number;
  /** 미확정 직원의 결근 후보 일수(합의된 휴무·병가·미리 지정한 휴무일은 뺀 값) */
  absent: number;
  /** 확정 직원의 지급 예정일(YYYY-MM-DD) */
  payDate: string;
  /** 지급 완료일. 없으면 아직 지급 전 */
  paidOn: string;
  /** 계약서에 급여일이 없어 일괄 확정에서 지급일을 정할 수 없는 미확정 직원 */
  noPayDay: boolean;
  /** 시급이 설정한 최저시급보다 낮은 직원 */
  belowMinWage: boolean;
  /** 계약 종료일이 이 달인 직원: 마지막 근로일과 근속 일수(입사일~종료일). 퇴직금 안내에 쓴다 */
  leaving?: { lastDay: string; tenureDays: number } | null;
}

export type CheckLevel = "must" | "check" | "info" | "ok";
export interface CheckItem {
  level: CheckLevel;
  text: string;
  people: { id: string; name: string }[];
}

const who = (list: CheckFacts[]) => list.map((f) => ({ id: f.id, name: f.name }));

export function payrollChecklist(facts: CheckFacts[], o: { month: string; thisMonth: string; today: string }): CheckItem[] {
  const out: CheckItem[] = [];
  if (facts.length === 0) return out;
  const drafts = facts.filter((f) => f.status === "draft");
  const confirmed = facts.filter((f) => f.status === "confirmed");
  const started = o.month <= o.thisMonth;
  const ended = o.month < o.thisMonth;

  const blocked = drafts.filter((f) => f.blocking > 0);
  if (blocked.length) out.push({ level: "must", text: "퇴근 기록이 빠졌거나 확인이 필요한 항목이 있습니다. 기록을 고치거나 직원별 화면에서 확인한 뒤에야 확정할 수 있습니다.", people: who(blocked) });

  const absent = drafts.filter((f) => f.absent > 0);
  if (absent.length) out.push({ level: "check", text: `근무표상 출근일인데 기록이 없는 날이 있습니다(${absent.map((f) => `${f.name} ${f.absent}일`).join(", ")}). 가게 휴무·연차·합의된 병가라면 '휴무일 지정'에 등록하세요. 아니라면 결근으로 보고 월급제는 결근 공제를 켜서 공제합니다.`, people: who(absent) });

  const below = facts.filter((f) => f.belowMinWage);
  if (below.length) out.push({ level: "check", text: "계약서의 시급이 설정한 최저시급보다 낮습니다. 계약서나 최저시급 설정을 확인하세요.", people: who(below) });

  for (const f of facts.filter((x) => x.leaving)) {
    const { lastDay, tenureDays } = f.leaving!;
    const md = `${Number(lastDay.slice(5, 7))}월 ${Number(lastDay.slice(8, 10))}일`;
    out.push(
      tenureDays >= 365
        ? { level: "check", text: `계약 종료일(${md})이 이 달이고 근속 ${tenureDays}일로 1년 이상입니다. 1주 15시간 이상 일했다면 퇴직금 대상입니다. 아래 '퇴직금 예상 계산'에서 예상액을 확인하고, 퇴직 후 14일 이내에 지급하세요.`, people: who([f]) }
        : { level: "info", text: `계약 종료일(${md})이 이 달입니다. 근속 ${tenureDays}일로 1년 미만이라 퇴직금 대상이 아닙니다.`, people: who([f]) },
    );
  }

  const noPay = drafts.filter((f) => f.noPayDay);
  if (noPay.length && started) out.push({ level: "check", text: "계약서에 급여일이 없어 '한꺼번에 확정'에서 제외됩니다. 직원별 화면에서 지급일을 입력해 확정하세요.", people: who(noPay) });

  const ready = drafts.filter((f) => f.blocking === 0);
  if (ready.length && started) {
    out.push(
      ended
        ? { level: "check", text: `${o.month.slice(5).replace(/^0/, "")}월 급여가 아직 확정되지 않았습니다. 금액을 확인하고 확정하세요.`, people: who(ready) }
        : { level: "info", text: "이번 달은 아직 진행 중입니다. 월이 끝난 뒤 확정하세요.", people: who(ready) },
    );
  }
  if (drafts.length && !started) out.push({ level: "info", text: "아직 시작하지 않은 달이라 확정할 수 없습니다.", people: [] });

  const overdue = confirmed.filter((f) => !f.paidOn && f.payDate && f.payDate < o.today);
  if (overdue.length) out.push({ level: "must", text: "지급 예정일이 지났는데 '지급 완료' 표시가 없습니다. 이체했다면 표시하고, 아직이라면 서둘러 지급하세요.", people: who(overdue) });
  const waiting = confirmed.filter((f) => !f.paidOn && !(f.payDate && f.payDate < o.today));
  if (waiting.length) out.push({ level: "info", text: "확정했고 지급을 기다리는 직원입니다. 이체한 뒤 '지급 완료'로 표시하세요.", people: who(waiting) });

  if (out.length === 0 || out.every((i) => i.level === "info" && i.people.length === 0)) {
    if (confirmed.length === facts.length && confirmed.every((f) => f.paidOn)) out.push({ level: "ok", text: "이 달 급여는 모두 확정하고 지급까지 마쳤습니다.", people: [] });
  }
  const order: Record<CheckLevel, number> = { must: 0, check: 1, info: 2, ok: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
