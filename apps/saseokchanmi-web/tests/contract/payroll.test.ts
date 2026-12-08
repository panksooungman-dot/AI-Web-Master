import { describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import type { SheetEvent } from "@/lib/contract/clock-sheet";
import { canConfirm, computePayroll, emptyInput, emptyRates, payrollCsv, payrollWindow, payslipHTML, type PayrollConfig, type PayrollInput, type PayrollRates } from "@/lib/contract/payroll";

const k = (s: string) => new Date(`${s}:00+09:00`).toISOString();
let n = 0;
const ev = (kind: "in" | "out", at: string, source: "device" | "admin" = "device"): SheetEvent => ({ id: `e${++n}`, kind, at: k(at), source, note: "" });
const shift = (date: string, a = "10:00", b = "14:00") => [ev("in", `${date}T${a}`), ev("out", `${date}T${b}`)];

const cfg = (over: Parameters<typeof buildConfig>[1] = {}): PayrollConfig => {
  const c = buildConfig(null, { type: "hourly", wage: "10000", ...over });
  return { type: c.type, wageType: c.wageType, wage: c.wage, start: c.start, useSched: c.useSched, sched: c.sched, workS: c.workS, workE: c.workE, brkS: c.brkS, brkE: c.brkE, days: c.days, holiday: c.holiday, basePay: c.basePay, allow: c.allow, ins: c.ins, payDay: c.payDay, termType: c.termType, end: c.end };
};
/** 월~금 10:00~14:00(휴게 없음) 주 20시간 */
const weekdays = (start: string, over: Parameters<typeof buildConfig>[1] = {}) => {
  const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start });
  const sched = base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: i === 6 ? ("week" as const) : ("off" as const), s: "", e: "", bs: "", be: "" }));
  return cfg({ wage: "12000", useSched: true, start, sched, holiday: "separate", ...over });
};
const run = (config: PayrollConfig, events: SheetEvent[], over: Partial<{ rates: PayrollRates; input: PayrollInput; minWage: number; month: string; premiumPay: boolean; premiumRate: 1 | 1.5; absenceDeduct: boolean; today: string; incomeTaxRate: number }> = {}) =>
  computePayroll({ month: over.month ?? "2026-11", events, config, deductBreak: false, premiumPay: over.premiumPay, premiumRate: over.premiumRate, absenceDeduct: over.absenceDeduct, incomeTaxRate: over.incomeTaxRate, today: over.today, minWage: over.minWage ?? 10320, rates: over.rates ?? emptyRates(), input: over.input ?? emptyInput() });
const RATES: PayrollRates = { pension: 4.5, health: 3.5, ltc: 12.95, employment: 0.9, localTax: 10 };

describe("시급제 기본급·주휴수당", () => {
  // 2026-11: 일요일은 1·8·15·22·29일. 근로 개시 11/2(월).
  const week = (mon: string, skip: number[] = []) => [0, 1, 2, 3, 4].filter((i) => !skip.includes(i)).flatMap((i) => shift(addDay(mon, i)));
  const addDay = (d: string, i: number) => new Date(Date.parse(`${d}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);

  it("개근한 주마다 주휴수당을 더하고, 결근한 주는 뺀다", () => {
    const events = [...week("2026-11-02"), ...week("2026-11-09", [2]), ...week("2026-11-16"), ...week("2026-11-23")];
    const s = run(weekdays("2026-11-02"), events);
    const byKey = Object.fromEntries(s.earnings.map((l) => [l.key, l]));
    expect(byKey.base.amount).toBe(19 * 4 * 12000); // 근무 19일 × 4시간
    expect(byKey.holiday.amount).toBe(3 * 48000); // 12,000 × (20/40) × 8 = 48,000, 4주 중 3주 개근
    expect(byKey.holiday.basis).toContain("개근 3주");
    expect(s.notes.join(" ")).toContain("11/15 주간");
    expect(s.gross).toBe(912000 + 144000);
    expect(s.net).toBe(s.gross); // 공제율 미설정
  });

  it("전달에 걸친 주(월 10/26~일 11/1)는 전달 출근 기록까지 보고 이 달에 계산한다", () => {
    const events = [...[0, 1, 2, 3, 4].flatMap((i) => shift(addDay("2026-10-26", i)))];
    const s = run(weekdays("2026-10-01"), events);
    expect(s.earnings.find((l) => l.key === "holiday")?.amount).toBe(48000); // 11/1 주 1주만 개근, 나머지 주는 기록 없음
    expect(s.earnings.find((l) => l.key === "base")?.amount).toBe(0); // 10월 근무는 이 달 기본급에 넣지 않는다
  });

  it("근로 개시 이전의 날은 소정근로일로 보지 않는다(개시 주는 개시일 이후 소정근로일로 판단)", () => {
    const events = [2, 3, 4].flatMap((i) => shift(addDay("2026-11-02", i))); // 수·목·금(11/4~6)만 출근
    const s = run(weekdays("2026-11-04"), events); // 개시 11/4(수)
    expect(s.earnings.find((l) => l.key === "holiday")?.amount).toBe(48000);
  });

  it("요일별 근무표가 없으면 주휴수당을 계산하지 않고 안내한다", () => {
    const s = run(cfg({ holiday: "separate" }), shift("2026-11-02"));
    expect(s.earnings.map((l) => l.key)).toEqual(["base"]);
    expect(s.notes.join(" ")).toContain("요일별 근무표가 없어 주휴수당을 자동 계산하지 못했습니다");
  });

  it("주휴수당을 별도로 지급하지 않는 계약이면 계산하지 않는다", () => {
    const s = run(weekdays("2026-11-02", { holiday: "none" }), week("2026-11-02"));
    expect(s.earnings.map((l) => l.key)).toEqual(["base"]);
  });

  it("1주 소정근로시간이 15시간 미만이면 주휴수당 대상이 아니다", () => {
    const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02" });
    const sched = base.sched.map((d, i) => (i < 3 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const }));
    const s = run(cfg({ wage: "12000", useSched: true, start: "2026-11-02", sched }), shift("2026-11-02"));
    expect(s.earnings.map((l) => l.key)).toEqual(["base"]);
    expect(s.notes.join(" ")).toContain("15시간 미만");
  });

  it("최저시급보다 낮으면 안내한다", () => {
    expect(run(cfg({ wage: "9000", holiday: "none" }), shift("2026-11-02")).notes.join(" ")).toContain("최저시급");
  });
});

describe("월급제", () => {
  it("기본급과 고정수당을 그대로 지급하고 근무 기록과 무관하다", () => {
    const c = cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "2000000", allow: [{ n: "식대", a: "100000" }, { n: "", a: "5000" }] });
    const s = run(c, []);
    expect(s.earnings.map((l) => [l.label, l.amount])).toEqual([["기본급", 2000000], ["식대", 100000]]);
    expect(s.gross).toBe(2100000);
    expect(s.notes.join(" ")).toContain("주휴수당이 포함");
  });

  it("근로 개시일이 이 달 중간이면 월급을 달력일수로 일할 계산한다", () => {
    const c = cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "2000000", start: "2026-11-15" });
    const s = run(c, []);
    expect(s.earnings.find((l) => l.key === "base")?.amount).toBe(1066667); // 11/15~11/30 = 16일 / 30일 → 2,000,000 × 16/30
    expect(s.notes.join(" ")).toContain("일할 계산");
  });
});

describe("공제와 조정", () => {
  // 하루 10시간 근무와 같은 소정근로시간(10:00~20:00, 휴게 없음)이라 연장 근무가 생기지 않는다.
  const flat = { holiday: "none" as const, workS: "10:00", workE: "20:00", brkS: "", brkE: "" };
  const base = () => run(cfg(flat), Array.from({ length: 10 }, (_, i) => shift(`2026-11-${String(2 + i).padStart(2, "0")}`, "10:00", "20:00")).flat(), { rates: RATES });

  it("설정한 공제율로 계산하고 10원 미만을 절사하며 장기요양은 건강보험료 기준이다", () => {
    const s = base();
    expect(s.gross).toBe(1000000); // 100시간 × 10,000원
    const d = Object.fromEntries(s.deductions.map((l) => [l.key, l.amount]));
    expect(d).toEqual({ pension: 45000, health: 35000, ltc: 4530, employment: 9000 });
    expect(s.deductionTotal).toBe(93530);
    expect(s.net).toBe(1000000 - 93530);
    expect(s.deductions.find((l) => l.key === "ltc")?.basis).toContain("건강보험료");
  });

  it("공제율이 0이면 그 항목은 계산하지 않고 안내한다", () => {
    const s = run(cfg({ holiday: "none" }), shift("2026-11-02"), { rates: { ...emptyRates(), pension: 4.5 } });
    expect(s.deductions.map((l) => l.key)).toEqual(["pension"]);
    expect(s.notes.join(" ")).toContain("공제율이 설정되지 않아 계산하지 않은 항목: 건강보험, 장기요양보험, 고용보험");
  });

  it("계약서에서 미적용으로 표시한 보험은 공제하지 않는다", () => {
    const c = cfg({ ...flat, ins: { emp: "n", acc: "y", pen: "n", hlt: "y" } });
    const s = run(c, Array.from({ length: 10 }, (_, i) => shift(`2026-11-${String(2 + i).padStart(2, "0")}`, "10:00", "20:00")).flat(), { rates: RATES });
    expect(s.deductions.map((l) => l.key)).toEqual(["health", "ltc"]);
    expect(s.notes.join(" ")).toContain("미적용으로 표시된 보험: 국민연금, 고용보험");
  });

  it("직접 입력한 금액이 자동 계산을 대신하고, 소득세·지방소득세·기타 지급·공제를 더한다", () => {
    const events = Array.from({ length: 10 }, (_, i) => shift(`2026-11-${String(2 + i).padStart(2, "0")}`, "10:00", "20:00")).flat();
    const input: PayrollInput = { ...emptyInput(), override: { health: 36000, incomeTax: 10000 }, extraEarnings: [{ label: "식대", amount: 50000 }], extraDeductions: [{ label: "가불", amount: 20000 }] };
    const s = run(cfg(flat), events, { rates: RATES, input });
    const d = Object.fromEntries(s.deductions.map((l) => [l.key, l.amount]));
    expect(d.health).toBe(36000);
    expect(d.ltc).toBe(4660); // 36,000 × 12.95% = 4,662 → 10원 미만 절사
    expect(d.incomeTax).toBe(10000);
    expect(d.localTax).toBe(1000); // 소득세의 10%
    expect(d["extra-d0"]).toBe(20000);
    expect(s.gross).toBe(1050000);
    expect(s.earnings.find((l) => l.label === "식대")?.basis).toBe("사업주 입력");
  });
});

describe("소득세율 자동 공제", () => {
  const flat = { holiday: "none" as const, workS: "10:00", workE: "20:00", brkS: "", brkE: "" };
  const events = () => Array.from({ length: 10 }, (_, i) => shift(`2026-11-${String(2 + i).padStart(2, "0")}`, "10:00", "20:00")).flat();
  const d = (s: ReturnType<typeof run>) => Object.fromEntries(s.deductions.map((l) => [l.key, l.amount]));

  it("세율을 총지급액에 곱해 소득세를 계산하고 지방소득세(10%)가 따로 붙는다 (3% → 합계 3.3%)", () => {
    const s = run(cfg(flat), events(), { incomeTaxRate: 3 });
    expect(s.gross).toBe(1000000);
    expect(d(s)).toEqual({ incomeTax: 30000, localTax: 3000 });
    expect(s.net).toBe(1000000 - 33000);
    expect(s.deductions.find((l) => l.key === "incomeTax")?.basis).toContain("소득세율 3%");
    expect(s.notes.join(" ")).toContain("소득세율 3%로 자동 계산");
  });
  it("10원 미만은 절사한다", () => {
    const s = run(cfg(flat), events(), { incomeTaxRate: 2.37 });
    expect(d(s).incomeTax).toBe(23700);
    expect(d(s).localTax).toBe(2370);
    const t = run(cfg(flat), events(), { incomeTaxRate: 0.333 });
    expect(d(t).incomeTax).toBe(3330);
    expect(d(t).localTax).toBe(330); // 333원 → 330원
  });
  it("세율이 없거나 0이면 자동 계산하지 않는다", () => {
    expect(d(run(cfg(flat), events()))).toEqual({});
    expect(d(run(cfg(flat), events(), { incomeTaxRate: 0 }))).toEqual({});
  });
  it("명세서에서 직접 입력한 소득세·지방소득세가 세율 자동 계산보다 우선한다", () => {
    const s = run(cfg(flat), events(), { incomeTaxRate: 3, input: { ...emptyInput(), override: { incomeTax: 12340 } } });
    expect(d(s).incomeTax).toBe(12340);
    expect(d(s).localTax).toBe(1230);
    expect(s.deductions.find((l) => l.key === "incomeTax")?.basis).toBe("사업주가 직접 입력한 금액");
    const z = run(cfg(flat), events(), { incomeTaxRate: 3, input: { ...emptyInput(), override: { incomeTax: 0 } } });
    expect(d(z)).toEqual({}); // 0을 직접 넣으면 면제
  });
  it("4대보험과 함께 계산해도 소득세는 보험료를 빼지 않은 총지급액 기준이다", () => {
    const s = run(cfg(flat), events(), { rates: RATES, incomeTaxRate: 3 });
    expect(d(s).incomeTax).toBe(30000);
    expect(s.deductionTotal).toBe(93530 + 33000);
  });
});

describe("확정 전 경고", () => {
  it("퇴근 기록 누락·출근 없는 퇴근은 확인(ack) 없이 확정할 수 없다", () => {
    const s = run(cfg({ holiday: "none" }), [ev("in", "2026-11-02T10:00"), ev("out", "2026-11-03T09:00")].slice(0, 1));
    expect(s.blocking.join(" ")).toContain("퇴근 기록이 없는 근무가 1건");
    expect(canConfirm(s, emptyInput())).toBe(false);
    expect(canConfirm(s, { ...emptyInput(), ack: true })).toBe(true);
    expect(canConfirm(run(cfg({ holiday: "none" }), shift("2026-11-02")), emptyInput())).toBe(true);
  });

  it("공제 합계가 총지급액보다 크면 막는다", () => {
    const s = run(cfg({ holiday: "none" }), shift("2026-11-02"), { input: { ...emptyInput(), extraDeductions: [{ label: "가불", amount: 999999 }] } });
    expect(s.errors.join(" ")).toContain("공제 합계가 총지급액보다");
    expect(canConfirm(s, { ...emptyInput(), ack: true })).toBe(false); // 확인 표시로도 넘길 수 없다
  });

  it("기록 조회 기간은 달 시작 8일 전부터 달 끝 이후까지", () => {
    const w = payrollWindow("2026-11");
    expect(Date.parse(w.from)).toBeLessThanOrEqual(Date.parse(k("2026-10-24T00:00")));
    expect(Date.parse(w.to)).toBeGreaterThan(Date.parse(k("2026-12-01T00:00")));
  });
});

describe("임금명세서 HTML", () => {
  it("법정 기재사항과 계산 방법을 담고 사용자 입력은 이스케이프한다", () => {
    const s = run(cfg({ holiday: "none" }), shift("2026-11-02"), { rates: RATES, input: { ...emptyInput(), extraEarnings: [{ label: "<b>식대</b>", amount: 5000 }] } });
    const html = payslipHTML(s, { biz: "<i>사색찬미</i>", owner: "황", name: "<script>x</script>", employeeNo: "근로개시 2026-11-02", payDate: "2026-12-10", revision: 2 });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>식대</b>");
    expect(html).not.toContain("<i>사색찬미</i>");
    for (const t of ["임 금 명 세 서", "2026년 11월", "2026년 12월 10일", "임금 총액", "공제 총액", "실수령액", "계산 방법", "근로기준법 제48조", "5인 미만", "정정 발행 2차"]) expect(html).toContain(t);
  });
});

describe("임금명세서 사업주 서명", () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const slip = () => run(cfg({ holiday: "none" }), shift("2026-11-02"), { rates: RATES });
  const meta = { biz: "사색찬미한정식", owner: "황명분", name: "홍길동", employeeNo: "x", payDate: "2026-12-10" };
  it("서명이 있으면 사업주 서명란에 이미지를 넣는다", () => {
    const html = payslipHTML(slip(), { ...meta, ownerSig: PNG });
    expect(html).toContain(`<span class="sgw">(서명)<img class="sg" src="${PNG}" alt="사업주 서명">`); // (서명) 글자 위에 겹쳐 찍는다
    expect(html).toContain("근로자 수령 확인"); // 근로자 서명란은 그대로 비워 둔다
  });
  it("사업자등록번호가 있으면 사업장 칸에 함께 표시하고, 없으면 표시하지 않는다", () => {
    expect(payslipHTML(slip(), { ...meta, bizNo: "123-45-67890" })).toContain("사업자등록번호 123-45-67890");
    expect(payslipHTML(slip(), meta)).not.toContain("사업자등록번호");
    expect(payslipHTML(slip(), { ...meta, bizNo: "<b>1</b>" })).not.toContain("<b>1</b>");
  });
  it("상단에는 설정과 상관없이 매장 로고가 제목 위에 들어간다", () => {
    for (const watermark of [true, false, undefined]) {
      const html = payslipHTML(slip(), { ...meta, watermark });
      expect(html).toContain('<img src="/images/logo.png" alt="사색찬미한정식"');
      expect(html.indexOf('alt="사색찬미한정식"')).toBeLessThan(html.indexOf("임 금 명 세 서"));
    }
  });
  it("워터마크는 설정이 켜진 경우에만 맨 앞에 넣는다", () => {
    const on = payslipHTML(slip(), { ...meta, watermark: true });
    expect(on.startsWith('<img class="wm" alt="" src="/images/logo.png">')).toBe(true);
    expect(payslipHTML(slip(), { ...meta, watermark: false })).not.toContain("wm");
    expect(payslipHTML(slip(), meta)).not.toContain('class="wm"');
  });
  it("서명이 없으면 기존처럼 빈 서명란이다", () => {
    expect(payslipHTML(slip(), meta)).not.toContain('alt="사업주 서명"');
    expect(payslipHTML(slip(), { ...meta, ownerSig: "" })).toContain("＿＿＿＿＿＿＿");
  });
  it("PNG data URL이 아니거나 속성을 깨뜨릴 값이면 넣지 않는다", () => {
    for (const bad of ["javascript:alert(1)", "https://x.example/sig.png", 'data:image/png;base64,AAAA" onerror="x', "data:image/svg+xml;base64,AAAA"]) {
      const html = payslipHTML(slip(), { ...meta, ownerSig: bad });
      expect(html).not.toContain('alt="사업주 서명"');
      expect(html).not.toContain("onerror");
    }
  });
});

describe("월급제 일할 계산", () => {
  const monthly = (over: Parameters<typeof buildConfig>[1] = {}) => cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "3000000", allow: [{ n: "식대", a: "300000" }], ...over });
  const amount = (c: PayrollConfig, key: string) => run(c, []).earnings.find((l) => l.key === key)?.amount;

  it("온달 근무면 일할하지 않는다", () => {
    const s = run(monthly({ start: "2026-10-01" }), []);
    expect(s.gross).toBe(3300000);
    expect(s.notes.join(" ")).not.toContain("일할 계산했습니다");
  });
  it("달 중간에 입사하면 기본급과 고정수당을 함께 일할한다", () => {
    const c = monthly({ start: "2026-11-11" }); // 11/11~11/30 = 20일 / 30일
    expect(amount(c, "base")).toBe(2000000);
    expect(amount(c, "allow:식대")).toBe(200000);
    expect(run(c, []).earnings.find((l) => l.key === "base")?.basis).toContain("20/30일");
  });
  it("달 중간에 계약이 끝나면(기간 정함) 끝난 날까지만 계산한다", () => {
    const c = monthly({ start: "2026-01-01", termType: "fixed", end: "2026-11-10" }); // 10일 / 30일
    expect(amount(c, "base")).toBe(1000000);
  });
  it("종료일이 있어도 기간을 정하지 않은 계약이면 퇴사로 보지 않는다", () => {
    expect(amount(monthly({ start: "2026-01-01", termType: "open", end: "2026-11-10" }), "base")).toBe(3000000);
  });
  it("입사일과 종료일이 같은 달이면 그 사이만, 근로 기간 밖의 달은 0원이다", () => {
    expect(amount(monthly({ start: "2026-11-11", termType: "fixed", end: "2026-11-20" }), "base")).toBe(1000000);
    const before = run(monthly({ start: "2026-12-01" }), []);
    expect(before.gross).toBe(0);
    expect(before.notes.join(" ")).toContain("근로 기간이 아니어서");
  });
  it("결근은 자동으로 깎지 않는다", () => {
    expect(run(monthly({ start: "2026-01-01" }), shift("2026-11-02")).gross).toBe(3300000);
  });
});

describe("연장·야간·휴일 근무 수당", () => {
  const runP = (c: PayrollConfig, ev: SheetEvent[], over: Parameters<typeof run>[2] = {}) => run(c, ev, { premiumPay: true, ...over });
  // 월~금 10:00~14:00(4시간). 시급 12,000원.
  const hourly = () => weekdays("2026-11-02", { holiday: "none" });
  // 월~금 09:00~18:00 휴게 1시간(8시간, 주 40시간) 월급 3,000,000원 + 식대 300,000원.
  const monthlyCfg = () => {
    const base = buildConfig(null, { type: "monthly", wageType: "월급", wage: "", basePay: "3000000", allow: [{ n: "식대", a: "300000" }], useSched: true, start: "2026-01-01" });
    const sched = base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "09:00", e: "18:00", bs: "12:00", be: "13:00" } : { ...d, t: "off" as const, s: "", e: "", bs: "", be: "" }));
    return cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "3000000", allow: [{ n: "식대", a: "300000" }], useSched: true, start: "2026-01-01", sched });
  };
  const line = (s: ReturnType<typeof run>, key: string) => s.earnings.find((l) => l.key === key);

  it("시급제: 하루 소정근로시간을 넘긴 시간은 가산분(0.5배)만 더한다", () => {
    const events = [...shift("2026-11-02", "10:00", "16:00"), ...shift("2026-11-03", "10:00", "14:00")]; // 월요일 2시간 초과
    const s = runP(hourly(), events);
    expect(line(s, "base")?.amount).toBe(120000); // 10시간 × 12,000 (초과분 1.0배 포함)
    expect(line(s, "overtime")?.amount).toBe(12000); // 12,000 × 0.5 × 2시간
    expect(line(s, "overtime")?.basis).toContain("출퇴근 기록");
    expect(s.gross).toBe(132000);
    expect(s.notes.join(" ")).toContain("5인 미만");
  });
  it("소정근로시간 안에서 일하면 연장수당이 없다", () => {
    const s = runP(hourly(), shift("2026-11-02", "10:00", "14:00"));
    expect(line(s, "overtime")).toBeUndefined();
  });
  it("월급제: 통상시급(월 소정근로시간 기준)의 1.5배로 계산한다", () => {
    const events = shift("2026-11-02", "09:00", "19:00"); // 10시간 근무(휴게 차감 없이 계산) → 하루 소정 8시간을 2시간 초과
    const s = runP(monthlyCfg(), events);
    const ordinary = Math.round(3300000 / (((40 + 8) * 365) / 7 / 12)); // 주 40시간 → 월 약 208.6시간
    expect(line(s, "overtime")?.amount).toBe(Math.round(ordinary * 1.5 * 2));
    expect(line(s, "overtime")?.basis).toContain(`통상시급 ${ordinary.toLocaleString("ko-KR")}원`);
    expect(s.gross).toBe(3300000 + Math.round(ordinary * 1.5 * 2));
  });
  it("시간을 직접 입력하면 자동 감지 대신 그 값을 쓰고, 0을 넣으면 계산하지 않는다", () => {
    const events = shift("2026-11-02", "10:00", "16:00");
    const manual = runP(hourly(), events, { input: { ...emptyInput(), hours: { overtime: 3 } } });
    expect(line(manual, "overtime")?.amount).toBe(18000); // 12,000 × 0.5 × 3
    expect(line(manual, "overtime")?.basis).toContain("사업주가 입력한 시간");
    const none = runP(hourly(), events, { input: { ...emptyInput(), hours: { overtime: 0 } } });
    expect(line(none, "overtime")).toBeUndefined();
  });
  it("야간·휴일 근무는 입력한 시간만 계산한다(시급제는 가산분, 월급제는 휴일만 전체 배율)", () => {
    const input = { ...emptyInput(), hours: { night: 4, holiday: 5 } };
    const h = runP(hourly(), [], { input });
    expect(line(h, "night")?.amount).toBe(24000); // 12,000 × 0.5 × 4
    expect(line(h, "holidaywork")?.amount).toBe(30000); // 12,000 × 0.5 × 5
    const m = runP(monthlyCfg(), [], { input });
    const ordinary = Math.round(3300000 / (((40 + 8) * 365) / 7 / 12));
    expect(line(m, "night")?.amount).toBe(Math.round(ordinary * 0.5 * 4));
    expect(line(m, "holidaywork")?.amount).toBe(Math.round(ordinary * 1.5 * 5));
  });
  it("근무표에 없는 날의 근무는 자동 가산하지 않고 안내한다", () => {
    const s = runP(hourly(), shift("2026-11-07", "10:00", "14:00")); // 토요일
    expect(line(s, "overtime")).toBeUndefined();
    expect(s.notes.join(" ")).toContain("근무표에 없는 날");
  });
  it("통상시급을 알 수 없으면 계산하지 않고 직접 입력하도록 안내한다", () => {
    const c = cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "", useSched: false });
    const s = runP(c, [], { input: { ...emptyInput(), hours: { night: 2 } } });
    expect(line(s, "night")).toBeUndefined();
    expect(s.notes.join(" ")).toContain("통상시급을 계산할 수 없어");
  });
  it("배율 1.0배: 시급제는 이미 기본급에 든 시간이라 추가 금액 없이 안내만 한다", () => {
    const s = runP(hourly(), shift("2026-11-02", "10:00", "16:00"), { premiumRate: 1, input: { ...emptyInput(), hours: { night: 2 } } });
    expect(line(s, "overtime")).toBeUndefined();
    expect(line(s, "night")).toBeUndefined();
    expect(s.gross).toBe(72000); // 6시간 × 12,000
    expect(s.notes.join(" ")).toContain("배율이 1.0배라 추가로 더할 금액이 없는 항목: 연장근무수당(2시간), 야간근무수당(2시간)");
  });
  it("배율 1.0배: 월급제는 월급 밖의 연장·휴일 시간을 통상시급 1.0배로 지급하고 야간 가산은 없다", () => {
    const ordinary = Math.round(3300000 / (((40 + 8) * 365) / 7 / 12));
    const s = runP(monthlyCfg(), shift("2026-11-02", "09:00", "19:00"), { premiumRate: 1, input: { ...emptyInput(), hours: { holiday: 3, night: 2 } } });
    expect(line(s, "overtime")?.amount).toBe(Math.round(ordinary * 1 * 2));
    expect(line(s, "holidaywork")?.amount).toBe(Math.round(ordinary * 1 * 3));
    expect(line(s, "night")).toBeUndefined();
    expect(line(s, "overtime")?.basis).toContain("× 1배 ×");
    expect(s.notes.join(" ")).toContain("1.0배(일한 시간의 임금)");
  });
  it("명세서에서 고른 배율이 급여 설정의 기본 배율보다 우선한다", () => {
    const events = shift("2026-11-02", "10:00", "16:00");
    const a = runP(hourly(), events, { premiumRate: 1, input: { ...emptyInput(), premiumRate: 1.5 } });
    expect(line(a, "overtime")?.amount).toBe(12000);
    const b = runP(hourly(), events, { premiumRate: 1.5, input: { ...emptyInput(), premiumRate: 1 } });
    expect(line(b, "overtime")).toBeUndefined();
  });
  it("설정이 꺼져 있으면(기본) 계산하지 않고, 넘긴 근무가 있었다고만 안내한다", () => {
    const events = shift("2026-11-02", "10:00", "16:00");
    const s = run(hourly(), events); // premiumPay 미지정 = 꺼짐
    expect(line(s, "overtime")).toBeUndefined();
    expect(s.gross).toBe(72000); // 6시간 × 12,000, 가산 없음
    expect(s.notes.join(" ")).toContain("수당 계산이 꺼져 있어");
  });
  it("명세서별 선택이 급여 설정의 기본값보다 우선한다", () => {
    const events = shift("2026-11-02", "10:00", "16:00");
    const on = run(hourly(), events, { premiumPay: false, input: { ...emptyInput(), premium: true } });
    expect(line(on, "overtime")?.amount).toBe(12000);
    const off = run(hourly(), events, { premiumPay: true, input: { ...emptyInput(), premium: false, hours: { night: 3 } } });
    expect(line(off, "overtime")).toBeUndefined();
    expect(line(off, "night")).toBeUndefined(); // 꺼져 있으면 입력한 시간도 계산하지 않는다
  });
});

describe("급여대장 CSV", () => {
  it("연장·야간·휴일수당 열이 있고 열 합계가 총지급액과 맞는다", () => {
    const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02" });
    const sched = base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const, s: "", e: "", bs: "", be: "" }));
    const st = run(cfg({ wage: "12000", useSched: true, start: "2026-11-02", sched, holiday: "none" }), shift("2026-11-02", "10:00", "16:00"), { premiumPay: true });
    const csv = payrollCsv([{ name: "홍길동", month: "2026-11", payDate: "2026-12-05", revision: 1, statement: st }]);
    const [head, row] = csv.trim().split("\r\n").map((l) => l.split(","));
    expect(head).toContain("연장·야간·휴일수당");
    const i = head.indexOf("연장·야간·휴일수당");
    expect(Number(row[i])).toBe(12000); // 소정 4시간, 6시간 근무 → 2시간 × 12,000 × 0.5
    const sum = [head.indexOf("기본급·고정수당(결근 공제 반영)"), head.indexOf("주휴수당"), i, head.indexOf("기타 지급")].reduce((t, k) => t + Number(row[k]), 0);
    expect(sum).toBe(Number(row[head.indexOf("총지급액")]));
  });
});

describe("월급제 결근 공제", () => {
  // 월~금 09:00~18:00 휴게 1시간(하루 8시간, 주 40시간), 월급 3,000,000원 + 식대 300,000원 → 통상시급 15,822원
  const monthlyCfg = () => {
    const base = buildConfig(null, { type: "monthly", wageType: "월급", wage: "", basePay: "3000000", allow: [{ n: "식대", a: "300000" }], useSched: true, start: "2026-01-01" });
    const sched = base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "09:00", e: "18:00", bs: "12:00", be: "13:00" } : { ...d, t: "off" as const, s: "", e: "", bs: "", be: "" }));
    return cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "3000000", allow: [{ n: "식대", a: "300000" }], useSched: true, start: "2026-01-01", sched });
  };
  const ordinary = Math.round(3300000 / (((40 + 8) * 365) / 7 / 12));
  const day = Math.round(ordinary * 8);
  // 11/2(월)~11/6(금) 중 11/5(목)만 출근하지 않은 주. 오늘은 11/6.
  const week = [...shift("2026-11-02", "09:00", "18:00"), ...shift("2026-11-03", "09:00", "18:00"), ...shift("2026-11-04", "09:00", "18:00"), ...shift("2026-11-06", "09:00", "18:00")];
  const T = { today: "2026-11-06" };
  const line = (s: ReturnType<typeof run>) => s.earnings.find((l) => l.key === "absence");

  it("기본은 꺼져 있어 공제하지 않고, 결근으로 보이는 날만 안내한다", () => {
    const s = run(monthlyCfg(), week, T);
    expect(line(s)).toBeUndefined();
    expect(s.gross).toBe(3300000);
    expect(s.notes.join(" ")).toContain("결근 공제가 꺼져 있어");
    expect(s.absence?.days.map((d) => d.date)).toEqual(["2026-11-05"]);
  });
  it("켜면 결근 하루의 임금과 그 주 주휴수당을 함께 공제한다", () => {
    const s = run(monthlyCfg(), week, { ...T, absenceDeduct: true });
    expect(line(s)?.amount).toBe(-(day + day)); // 통상시급 × 8시간 + 주휴 8시간
    expect(line(s)?.basis).toContain("11/05");
    expect(s.gross).toBe(3300000 - 2 * day);
  });
  it("주휴수당 공제를 끄면 결근한 날의 임금만 뺀다", () => {
    const s = run(monthlyCfg(), week, { ...T, input: { ...emptyInput(), absence: { enabled: true, weeklyHoliday: false } } });
    expect(line(s)?.amount).toBe(-day);
  });
  it("합의된 휴무·병가로 표시한 날은 공제하지 않는다", () => {
    const s = run(monthlyCfg(), week, { ...T, input: { ...emptyInput(), absence: { enabled: true, leaveDates: ["2026-11-05"] } } });
    expect(line(s)).toBeUndefined();
    expect(s.gross).toBe(3300000);
    expect(s.absence?.days[0].leave).toBe(true);
    expect(s.notes.join(" ")).toContain("합의된 휴무·병가로 표시해 공제하지 않은 날: 11/05");
  });
  it("미리 지정한 휴무일은 명세서에서 체크하지 않아도 공제에서 빠지고 표시된다", () => {
    const s = computePayroll({ month: "2026-11", events: week, config: monthlyCfg(), deductBreak: false, minWage: 10320, rates: emptyRates(), input: { ...emptyInput(), absence: { enabled: true } }, today: "2026-11-06", leaveDates: ["2026-11-05"] });
    expect(line(s)).toBeUndefined();
    expect(s.gross).toBe(3300000);
    expect(s.absence?.days[0]).toMatchObject({ date: "2026-11-05", leave: true, registered: true });
  });
  it("명세서 선택이 급여 설정의 기본값보다 우선한다", () => {
    expect(line(run(monthlyCfg(), week, { ...T, absenceDeduct: true, input: { ...emptyInput(), absence: { enabled: false } } }))).toBeUndefined();
    expect(line(run(monthlyCfg(), week, { ...T, absenceDeduct: false, input: { ...emptyInput(), absence: { enabled: true } } }))?.amount).toBe(-2 * day);
  });
  it("오늘은 아직 끝나지 않았으므로 기록이 없어도 결근 후보에 넣지 않는다", () => {
    // 11/5(목)에 기록이 없어도 오늘이 11/5이면 아직 출근 전일 수 있다. 하루 지난 11/6부터 후보가 된다.
    expect(run(monthlyCfg(), week, { today: "2026-11-05" }).absence?.days).toEqual([]);
    expect(run(monthlyCfg(), week, { today: "2026-11-06" }).absence?.days.map((d) => d.date)).toEqual(["2026-11-05"]);
  });
  it("오늘 이후의 날, 근로 기간 밖의 날은 결근으로 세지 않는다", () => {
    expect(run(monthlyCfg(), week, { today: "2026-11-04" }).absence?.days).toEqual([]);
    const c = { ...monthlyCfg(), start: "2026-11-06" }; // 11/6 입사
    expect(run(c, shift("2026-11-06", "09:00", "18:00"), T).absence?.days).toEqual([]);
  });
  it("결근한 주마다 주휴수당을 한 번만 공제하고, 지급액을 넘으면 넘지 않게 조정한다", () => {
    const two = [...shift("2026-11-02", "09:00", "18:00"), ...shift("2026-11-03", "09:00", "18:00")]; // 11/4~11/6 결근 3일, 같은 주(오늘은 후보가 아니므로 11/7에 확인하는 상황)
    const s = run(monthlyCfg(), two, { today: "2026-11-07", absenceDeduct: true });
    expect(line(s)?.amount).toBe(-(3 * day + day));
    const tiny = { ...monthlyCfg(), basePay: "100000", allow: [] };
    const t = run(tiny, [], { today: "2026-11-30", absenceDeduct: true });
    expect(t.gross).toBeGreaterThanOrEqual(0); // 공제가 지급액을 넘지 않는다
    expect(Math.abs(line(t)?.amount ?? 0)).toBeLessThanOrEqual(100000);
  });
  it("요일별 근무표가 없으면 결근을 찾지 못하고, 시급제는 대상이 아니다", () => {
    const noSched = cfg({ type: "monthly", wageType: "월급", wage: "", basePay: "3000000", useSched: false });
    const s = run(noSched, [], { absenceDeduct: true });
    expect(s.absence?.days).toEqual([]);
    expect(s.notes.join(" ")).toContain("요일별 근무표가 없어 결근을 자동으로 찾지 못했습니다");
    expect(run(cfg({ wage: "12000" }), []).absence).toBeUndefined();
  });
});
