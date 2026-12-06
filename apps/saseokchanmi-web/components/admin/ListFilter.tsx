"use client";

import { inputCls } from "./ui";

/** 목록 위의 이름 검색 + "처리할 것만 보기" 체크. 검색어가 있거나 체크하면 몇 건이 보이는지도 알려 준다. */
export function ListFilter({
  id,
  query,
  onQuery,
  onlyLabel,
  only,
  onOnly,
  shown,
  total,
}: {
  id: string;
  query: string;
  onQuery: (q: string) => void;
  onlyLabel: string;
  only: boolean;
  onOnly: (v: boolean) => void;
  shown: number;
  total: number;
}) {
  const filtering = query.trim() !== "" || only;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="w-full sm:w-64">
        <label htmlFor={`${id}-q`} className="sr-only">
          이름 검색
        </label>
        <input id={`${id}-q`} type="search" className={inputCls} placeholder="이름으로 찾기" value={query} onChange={(e) => onQuery(e.target.value)} />
      </div>
      <label htmlFor={`${id}-only`} className="flex items-center gap-2 text-sm text-foreground">
        <input id={`${id}-only`} type="checkbox" className="h-4 w-4 accent-primary" checked={only} onChange={(e) => onOnly(e.target.checked)} />
        {onlyLabel}
      </label>
      {filtering ? (
        <p role="status" className="text-sm text-muted">
          {total}건 중 {shown}건
        </p>
      ) : null}
    </div>
  );
}
