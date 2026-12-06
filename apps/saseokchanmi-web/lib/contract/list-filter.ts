/** 관리자 목록의 이름 검색. 앞뒤 공백·대소문자·띄어쓰기 차이를 무시하고 부분 일치로 찾는다. */
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = norm(query);
  if (!q) return true;
  return fields.some((f) => f != null && norm(f).includes(q));
}
