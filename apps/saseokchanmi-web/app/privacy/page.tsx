import type { Metadata } from "next";
import { Container } from "@cnbiz/layout-primitives";
import { PageHero } from "@/components/ui/PageHero";

const TITLE = "개인정보처리방침";
const DESCRIPTION = "사색찬미한정식이 예약과 안내에 쓰는 개인정보의 항목, 목적, 보유 기간, 처리 업체와 손님의 권리를 안내합니다.";
/** 방침을 게시한 날. 내용을 고치면 함께 바꾼다. */
const EFFECTIVE = "2026년 12월 27일";

export const metadata: Metadata = { title: TITLE, description: DESCRIPTION, alternates: { canonical: "/privacy" } };

const COLLECTED = [
  ["전화 예약·문의", "전화번호, 통화 시각, 통화 녹음을 옮긴 글, 이름, 방문일·시간·인원, 요청사항", "예약 접수·확인, 안내"],
  ["앱·네이버 예약", "이름, 전화번호, 방문일·시간·인원, 요청사항", "예약 관리, 안내"],
  ["안내 메시지", "전화번호, 예약 내용, 발송 결과", "접수·확정·전날 안내"],
  ["예약 확인 화면", "방문 여부·변경 요청에 대한 답과 누른 시각", "방문 확인, 자리 준비"],
  ["입금 확인", "입금자명, 금액, 입금 시각", "입금 확인"],
  ["홈페이지 방문", "쿠키, 접속 기록, 기기·브라우저 정보", "방문 통계"],
];

const VENDORS = [
  ["솔라피(SOLAPI)", "알림톡·문자 발송", "국내 사업자"],
  ["OpenAI", "통화 녹음을 글로 옮기고 예약 내용 정리", "국외 사업자(미국)"],
  ["Vercel", "홈페이지 서버 운영", "국외 사업자(미국)"],
  ["Neon", "데이터베이스 보관", "국외 사업자(미국)"],
  ["Google (Firebase)", "예약 앱 정보 보관", "국외 사업자(미국)"],
  ["Slack", "매장 내부 예약 알림", "국외 사업자(미국)"],
  ["Google, 네이버", "방문 통계", "Google 국외(미국), 네이버 국내"],
];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse break-keep text-left text-xs sm:text-sm">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border border-secondary bg-secondary/40 px-2 py-2 font-semibold sm:px-3 text-foreground">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, i) => (
                <td key={i} className="border border-secondary px-2 py-2 align-top sm:px-3 leading-relaxed text-foreground">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const H2 = "mt-10 text-lg font-bold text-foreground";
const P = "mt-3 text-sm leading-relaxed text-foreground";
const UL = "mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground";

export default function PrivacyPage() {
  return (
    <>
      <PageHero eyebrow="Privacy" title={TITLE} description="사색찬미한정식은 예약과 안내에 필요한 정보만 처리합니다." />
      <section className="bg-background py-16">
        <Container>
          <div className="mx-auto max-w-3xl">
          <h2 className="text-lg font-bold text-foreground">1. 수집하는 개인정보와 목적</h2>
          <Table head={["경우", "항목", "목적"]} rows={COLLECTED} />
          <p className={P}>홈페이지는 구글 애널리틱스와 네이버 애널리틱스를 씁니다. 브라우저 설정에서 쿠키를 거부할 수 있으며, 거부해도 홈페이지는 볼 수 있습니다.</p>

          <h2 className={H2}>2. 보유 기간과 파기</h2>
          <p className={P}>목적을 이룬 정보는 지체 없이 지웁니다. 법령에 보관 의무가 있으면 그 기간 동안 보관합니다.</p>
          <ul className={UL}>
            <li>예약·통화 기록: 방문일 또는 통화일부터 1년</li>
            <li>통화 녹음 파일: 매장 서버에 저장하지 않고 글로 옮긴 내용만 남깁니다. 매장 휴대폰의 녹음은 30일이 지나면 지웁니다.</li>
            <li>입금 내역: 입금 당일 확인용이며, 이후 새 입금이 들어올 때 지웁니다.</li>
          </ul>
          <p className={P}>전자 파일은 복구할 수 없는 방법으로 삭제하고, 종이 문서는 파쇄합니다.</p>

          <h2 className={H2}>3. 처리 위탁, 국외 이전, 제3자 제공</h2>
          <p className={P}>매장은 손님 정보를 팔지 않으며, 법령에 따른 경우 외에는 동의 없이 제3자에게 제공하지 않습니다. 서비스 운영을 위해 아래 업체를 이용합니다.</p>
          <Table head={["업체", "맡기는 일", "사업자 소재"]} rows={VENDORS} />
          <p className={P}>통화 녹음은 통화가 끝난 뒤 인터넷으로 OpenAI에 전송되어 처리됩니다. 원하지 않으시면 통화 때 말씀해 주시거나 네이버 예약을 이용해 주세요.</p>
          <p className={P}>매장 내부 알림(Slack)에는 전화번호를 넣지 않고, 이름은 넣더라도 가운데 글자를 가립니다. 네이버 예약·톡톡에서 입력한 정보에는 네이버의 개인정보처리방침도 적용됩니다.</p>

          <h2 className={H2}>4. 안전 조치와 손님의 권리</h2>
          <p className={P}>매장은 관리자 비밀번호 확인, 암호화 통신(HTTPS), 접근 권한 제한, 비밀 키 관리로 개인정보를 보호합니다.</p>
          <p className={P}>
            손님은 언제든지 자신의 정보에 대해 <b>열람, 정정, 삭제, 처리 정지</b>를 요청할 수 있습니다. 매장 전화 031-945-8004로 말씀해 주시면 본인 확인 후 지체 없이 처리합니다.
          </p>

          <h2 className={H2}>5. 책임자, 문의, 시행일</h2>
          <ul className={UL}>
            <li>개인정보 보호책임자: 박성만</li>
            <li>연락처: 031-945-8004</li>
            <li>주소: 경기 파주시 광탄면 만장산로 363</li>
          </ul>
          <p className={P}>침해 신고나 상담은 아래 기관에도 할 수 있습니다.</p>
          <ul className={UL}>
            <li>개인정보분쟁조정위원회: 1833-6972</li>
            <li>개인정보침해신고센터: 국번 없이 118</li>
            <li>경찰청 사이버범죄 신고: 국번 없이 182</li>
          </ul>
          <p className={P}>이 방침은 {EFFECTIVE}부터 적용합니다. 내용이 바뀌면 홈페이지에 알립니다.</p>
          </div>
        </Container>
      </section>
    </>
  );
}
