/** 구조화 데이터(JSON-LD) 한 블록. 서버에서 그대로 HTML에 넣어 검색 로봇이 JS 없이 읽는다. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
