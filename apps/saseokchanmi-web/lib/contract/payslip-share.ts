/**
 * 직원에게 급여명세서 확인 링크를 카톡·문자로 직접 보낼 때 붙여넣는 안내 문구.
 * 링크만으로는 아무것도 보이지 않고(출퇴근 PIN 4자리가 맞아야 한다), 금액은 문구에 넣지 않는다.
 */
export function payslipShareText(o: { biz: string; name: string; month: string; payDate: string; url: string }): string {
  const m = Number(o.month.slice(5, 7));
  const pay = /^\d{4}-\d{2}-\d{2}$/.test(o.payDate) ? ` 지급일은 ${Number(o.payDate.slice(5, 7))}월 ${Number(o.payDate.slice(8, 10))}일입니다.` : "";
  return [`[${o.biz || "급여명세서"}] ${o.name}님, ${m}월 급여명세서가 확정되었습니다.${pay}`, "아래 링크에서 출퇴근에 쓰는 PIN 숫자 4자리를 입력하면 확인하고 저장할 수 있습니다.", o.url].join("\n");
}
