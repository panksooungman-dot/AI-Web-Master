# CHANGELOG

프로젝트 변경 이력을 기록합니다.

---

## 2026-12-05

### 추가 (Added)

- **`apps/lecture-editor-web` — 렌더링 전 구간별 시각적 검토 화면 추가(Vrew 참고)**: 지금까지는
  `analyze`가 끝나면 사람이 확인할 틈 없이 바로 `render`까지 자동 진행되고, 검토 수단은
  `review.txt`(순수 텍스트) 하나뿐이었다. 사용자가 Vrew(vrew.ai)의 "발화 구간마다 썸네일+
  텍스트+타임스탬프를 나란히 보여주는" 체험판 화면을 참고 자료로 제시한 뒤, "수백 개 지문을
  렌더링 전에 빠르게 훑어보며 자동 컷이 잘못된 곳만 찾아 수정 지시"하는 용도로 같은 레이아웃을
  적용하기로 확정(Vrew는 사람이 직접 자막을 편집하는 반자동 도구이고, 이 기능은 그 UI만 빌려와
  "완전 자동 + 승인 전 빠른 확인"이라는 기존 설계 방향은 그대로 유지)
  - `lib/jobs/types.ts` — `JobStatus`에 `"review"` 추가(analyzing과 rendering 사이, 사람의
    승인을 기다리는 상태)
  - `lib/jobs/runner.ts` — `processNewJob()`이 analyze 완료 후 바로 render하지 않고 `"review"`
    상태에서 멈추도록 변경. 신규 `approveAndRender()`(검토 화면의 "승인하고 렌더링 시작"
    버튼이 호출)가 실제 render를 수행. `processRevision()`은 아직 한 번도 렌더링한 적이 없는
    (최초 검토 단계의) 수정 지시는 반영 후 다시 `"review"`로 돌아가고, 이미 완성 영상을 한 번
    본 뒤의 수정 지시는 기존처럼 즉시 재렌더링한다 — 검토 단계에서 반복 수정마다 매번 전체
    렌더링을 돌리면 수백 개 처리 시 비용이 커지기 때문
  - `lib/jobs/edl.ts`(신규) — Python `lecture_editor/edl.py`가 저장하는 EDL JSON 스키마를
    그대로 미러링하는 TypeScript 타입 + 읽기 함수. `app/api/jobs/[id]/edl/route.ts`(신규)로
    구간 배열을 그대로 노출
  - `lib/jobs/thumbnail.ts`(신규) — ffmpeg로 각 구간 시작 시각의 프레임 1장을 추출해 캐싱.
    파일명에 시작 시각(ms)을 포함시켜, 수정 지시로 구간 경계가 바뀌면 과거 썸네일이 자동으로
    무효화되고 새로 생성되도록 함. `app/api/jobs/[id]/thumbnail/[segmentId]/route.ts`(신규)로
    서빙
  - `app/api/jobs/[id]/approve/route.ts`(신규) — `"review"` 상태가 아니면 409, 맞으면
    `approveAndRender()` 호출
  - `app/api/jobs/[id]/revise/route.ts` — 수정 요청 게이팅 조건에 `"review"` 상태 추가(기존
    `"done"`/`"error"`만 허용하던 것에서 확장)
  - `components/SegmentReview.tsx`(신규) — 구간마다 썸네일·KEEP/CUT 배지·타임스탬프·사유
    (설명/재촬영 감지/무음 등)·줌 정보·인식된 텍스트를 한 줄로 보여주는 Vrew 스타일 리스트.
    상단에 "원본 N초 → 편집 후 예상 M초 (K/N개 구간 유지)" 요약 표시
  - `components/JobStatusView.tsx` — `"review"` 상태일 때 `SegmentReview` + "승인하고
    렌더링 시작" 버튼을 표시하도록 확장. 기존 자연어 수정 지시 입력창은 `"done"` 상태뿐
    아니라 `"review"` 상태에서도 노출되도록 조건 일반화(동일한 API를 재사용, 새 입력 UI
    없음)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npx eslint .`(0 errors), `npm run build` 통과(신규
  라우트 3개 — `approve`·`edl`·`thumbnail/[segmentId]` — 포함 전 라우트 정상 생성)
- **실제 E2E**: `lecture-auto-editor` Python 패키지를 이 환경에 설치(`pip install -e .`,
  네트워크가 필요한 Whisper 모델 다운로드·Anthropic API 호출 없이도 `render` 명령은 동작함을
  활용)한 뒤, ffmpeg 합성 영상(12초, 색상 패턴)과 5개 구간(KEEP 3·CUT 2, 줌·얼굴 추적 정보
  포함)짜리 수작업 EDL을 만들어 실제 job으로 구성 → 로그인 → `/jobs/:id` 접속 → 검토 화면에
  5개 구간 전부 실제 ffmpeg 썸네일과 함께 정상 렌더링됨을 스크린샷으로 확인(콘솔 에러 0건)
  → "승인하고 렌더링 시작" 클릭 → 실제 `render` CLI 실행 → 완성 영상 생성 확인, 길이가 KEEP
  구간 합(3+4+1.5=8.5초)과 거의 정확히 일치(8.52초)함을 `ffprobe`로 확인해 CUT 구간이 실제로
  제외되고 렌더링됐음을 검증 → 완료 화면(다운로드 버튼·기존 텍스트 검토표)과 실제 다운로드
  (`video/mp4`, 유효한 MP4) 확인
  - **이 세션에서 검증하지 못한 부분**: 검토 단계에서의 자연어 수정 지시(`processRevision`이
    재렌더링 없이 `"review"`로 복귀하는 경로)는 `ANTHROPIC_API_KEY`가 이 환경에 없어 실제
    Claude 호출까지는 확인하지 못함 — 코드 경로(가드 조건·상태 전이)는 리뷰로 확인했으나,
    실제 키가 있는 환경에서 별도 확인 필요
  - 검증에 사용한 스크래치 Python 설치(`pip install -e .`의 `.egg-info` 빌드 산출물 — 이미
    `.gitignore` 대상)·테스트 서버·합성 영상·수작업 job 데이터는 검증 후 전부 삭제

---

## 2026-09-13 (3)

### 추가 (Added)

- **계약서 하단에 "계약 당사자"(공급자·의뢰자 정보 + 전자서명) 섹션 추가**: "계약서는 중요한
  문서라서 하단에 공급자 정보와 의뢰자정보를 입력하고 전자서명이나 공급자는 싸인하고
  전자도장이 있는데 활용하는 방법"이라는 요청. 실제 전자계약 서비스(사용자가 이미 쓰고
  있다고 밝힌 sign.smileedi.com 포함) 연동은 이 샌드박스에서 해당 도메인 접근이 네트워크
  정책상 차단되어 API 스펙을 확인할 수 없었고, 사용자도 "자체 구현으로 진행"을 확정해 별도
  계정·API 키 없이 캔버스 서명 + 업로드된 도장 이미지로 구현했다(법적으로는 공인전자서명이
  아닌 이미지 기반 확인 수준임을 관리자·의뢰자 화면 양쪽에 명시)
  - `lib/contracts/types.ts` — `ContractPartyInfo`(공급자/의뢰자 공통 6개 필드)·
    `ContractSupplierInfo`(+ `sealImageUrl`, 공급자는 계약서마다 새로 서명하지 않고 미리
    업로드해둔 도장/서명 이미지 하나를 재사용하는 실무 관행을 반영)·
    `ContractDocumentDetails`(supplier/client 오버레이)·`ContractSignature`(의뢰자가 캔버스에
    그린 서명, `imageDataUrl`/`signerName`/`signedAt`) 신규 추가. `ContractRecord`에
    `document?`·`clientSignature?` 필드 추가
  - `lib/contracts/document.ts`(신규) — `buildDefaultContractDocument()`. 공급자 기본값은
    `lib/estimates/document.ts`의 `buildDefaultEstimateDocument()`와 동일한 실제 CNBIZ
    정보(회사명·사업자번호·대표자 등)를 재사용 — 같은 회사이므로 견적서·계약서 공급자 정보가
    서로 다를 이유가 없음
  - `lib/contracts/registry.ts` — `updateContractDocument()`·`recordContractClientSignature()`
    신규 추가(둘 다 setDoc 기반 upsert, 기존 `updateContractResult()`와 동일 원칙). 재서명은
    기존 서명을 그대로 덮어쓰도록 허용(계약 조건이 바뀌어 다시 서명해야 하는 경우 대비)
  - `lib/contracts/notify.ts`(신규) — `notifyAdminOfContractSignature()`.
    `lib/estimates/notify.ts`의 `notifyAdminOfEstimateActivity()`와 완전히 동일한 원칙(이메일·
    Slack·SOLAPI 3채널 재사용, 알림 성공 여부와 무관하게 서명 사실 자체는 항상
    `success:true`로 Audit Log 기록) — 새 알림 로직을 만들지 않고 그대로 복제
  - `lib/audit/log.ts`의 `AuditAction`에 `"contract.client_signature"` 추가,
    `app/developer/{audit-log,errors}/page.tsx` 라벨/톤 갱신
  - `app/api/contracts/[id]/route.ts`의 `PATCH`를 확장해 `result`·`document`를 각각 독립적으로
    (또는 함께) 저장 가능하게 함 — 필드 누락 시 400
  - `app/api/quote/public/[token]/contract-signature/route.ts`(신규) — 의뢰자가 로그인 없이
    서명을 제출하는 공개 엔드포인트. `/api/quote/public` prefix라 기존 RBAC 예외를 그대로
    상속(추가 게이팅 변경 없음). `decision`/`message`와 동일한 "토큰이 가리키는 최신 계약서
    1건에만 적용" 원칙. 서명자 이름·`data:image/png;base64,` 형식·크기 상한(2MB) 검증
  - `components/quote/SignaturePad.tsx`(신규) — 마우스/터치로 그리는 서명 캔버스. `canvas`
    내부 드로잉 해상도와 `w-full`로 인해 좁은 화면에서 달라지는 CSS 표시 크기 간 좌표
    스케일을 보정해 모바일에서도 터치 위치와 선이 어긋나지 않도록 함
  - `app/developer/contracts/[id]/page.tsx` — "계약 당사자" Card 신규 추가. 공급자·의뢰자
    정보 6개 필드(`PartyInfoFields` 공용 컴포넌트로 양쪽에 동일하게 재사용) + 공급자 도장/서명
    이미지 업로드(기존 `POST /api/inquiries/upload` 엔드포인트 재사용, 별도 업로드 백엔드
    신규 없음) + 의뢰자 서명 표시(제출 전엔 "서명 대기 중" 배지, 제출 후엔 이미지+서명자+
    시각). "변경사항 저장"이 `result`와 `document`를 함께 PATCH
  - `app/quote/[token]/contract/page.tsx` — 계약서 본문 하단에 공급자(갑)/의뢰자(을) 정보와
    도장 이미지를 표시하고, 그 아래 별도 Card로 전자서명 섹션(이름 입력 + `SignaturePad` +
    제출 버튼) 추가. 이미 서명한 경우 제출된 서명 이미지·서명자·시각을 표시하고 "서명 다시
    하기"로 재서명 가능. 서명 제출은 `handleSubmitSignature()`가 곧바로
    `/api/quote/public/[token]/contract-signature`를 호출
  - 테스트(신규 6개): `tests/contracts/registry.test.ts`에 `updateContractDocument()`·
    `recordContractClientSignature()`(재서명 덮어쓰기 포함) 검증 4개 추가,
    `tests/contracts/document.test.ts`(신규 2개) — 기본값 폴백과 저장된 값 우선순위 검증

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과(신규
  `/api/quote/public/[token]/contract-signature` 라우트 포함 기존 라우트 전부 정상 생성)
- `npx vitest run tests/contracts tests/audit`(4 files, 31 tests 전부 통과, 신규 6개 포함)
- 로컬 dev 서버 + curl로 실제 API 왕복 전 구간 검증: 계약서·고객사·주문(shareToken) 시딩 →
  관리자 `PATCH`로 공급자/의뢰자 정보 + 도장 이미지 URL 저장 확인 → 의뢰자 공개 조회
  API에서 서명 전 `clientSignature: undefined` 확인 → 실제 PNG data URL로
  `POST .../contract-signature` 제출(로그인 없이) → 관리자 `GET`·의뢰자 공개 `GET` 양쪽에
  서명자명·서명 이미지가 즉시 반영됨을 확인 → `GET /api/audit?action=contract.client_signature`에
  `success:true`와 3채널 모두 "환경 변수 미설정으로 건너뜀" 상세가 정확히 기록됨을 확인(알림
  채널 미설정이 서명이라는 비즈니스 사실 자체를 덮지 않음) → 서명자 이름 누락(400)·잘못된
  이미지 형식(400)·존재하지 않는 토큰(404)·PATCH에 result/document 둘 다 없음(400) 4가지
  오류 경로 확인
  - 이 환경에는 브라우저 자동화 도구가 없어 `SignaturePad`의 실제 마우스/터치 드로잉과
    좌표 스케일 보정 로직 자체는 코드 리뷰 수준으로만 검증했다 — 서명 제출 API가 받는
    이미지 데이터가 정확히 저장·전파되는지는 실제 PNG data URL로 API 계층까지는 검증했지만,
    캔버스에서 그 데이터가 어떻게 만들어지는지는 실제 브라우저 조작으로 재현하지 못했다
  - smileedi.com 등 외부 전자계약 서비스 연동은 이번 범위에 포함하지 않음 — 사용자가 자체
    구현으로 진행을 확정했고, 이 환경에서는 해당 도메인 접근이 차단되어 API 스펙 확인
    자체가 불가능했다. 실제 연동이 필요해지면 이 코드베이스의 기존 provider 추상화 패턴
    (`lib/contact/email/providers/`, `lib/inquiries/solapi.ts`)과 동일한 방식으로 별도 작업 필요
  - 검증에 사용한 dev 서버·테스트 계정·시딩한 계약서/고객사/주문 레코드는 검증 후 전부
    종료·삭제(`/tmp` 하위 fs 폴백 데이터, git 미추적)

---

## 2026-09-13 (2)

### 추가 (Added)

- **`/developer/contracts/[id]` — 계약서 조항 전체를 관리자가 직접 수정할 수 있게 변경**:
  지금까지 계약서 상세 화면은 AI가 생성한 `ContractResult`를 완전히 읽기 전용으로만
  보여줬다("계약서 부분은 수정할수 있게 만들어 줘" 요청). 견적서(`EstimateRecord.document`)는
  AI 산출물(`result`)과 별개로 "건명·유효기간·제안금액" 같은 정형 양식 필드를 덧씌우는
  구조이지만, 계약서는 조항(개요·범위·일정·조건 등) 전체가 곧 문서 내용이라 편집 대상과
  표시 대상이 동일하다고 판단해 별도 오버레이 필드를 두지 않고 `result` 자체를 저장·수정하는
  방식으로 구현했다
  - `lib/contracts/registry.ts` — `updateContractResult(id, result)` 신규 추가.
    `updateEstimateDocument()`와 동일하게 `setDoc()` 기반 upsert라 list+replaceAll 경합에서
    자유롭다(`createContract()`의 기존 주석이 이미 설명하는 경합과 동일 계열)
  - `app/api/contracts/[id]/route.ts` — `PATCH` 핸들러 신규 추가(`{ result }` 받아
    `updateContractResult()` 호출). `app/api/estimates/[id]/route.ts`의 PATCH와 동일한 검증
    수준(요청 파싱 실패·`result` 필드 누락 시 400, 존재하지 않는 id면 404)
  - `app/developer/contracts/[id]/page.tsx` — 전체를 편집 가능한 폼으로 재작성. 제목·계약
    금액·통화·VAT 포함 여부·프로젝트 개요·계약 목적·개발 일정·유지보수·변경 요청 규정·계약
    해지 조건·저작권·비밀유지는 입력창/텍스트영역으로, 개발 범위·제외 범위·결제 조건·산출물·
    검수 조건·기타 특약(문자열 배열 6종)은 신규 `ListEditor` 컴포넌트(항목 추가/삭제/수정)로
    편집. "변경사항 저장" 버튼으로 PATCH 호출, 저장 전 공백 항목은 `sanitizeResult()`로
    제거. 별도 미리보기/편집 모드 구분 없이 견적서 페이지와 동일하게 상시 편집 가능한 문서
    형태로 통일
  - 의뢰자 공개 페이지(`/quote/[token]/contract`)는 코드 변경 없이 그대로 반영된다 — 이미
    같은 공개 조회 API(`/api/quote/public/[token]`)를 거쳐 동일한 `contract.result` 필드를
    읽고 있어, 관리자가 저장한 수정 내용이 별도 배선 없이 바로 노출된다
  - 테스트(신규 2개): `tests/contracts/registry.test.ts`에 `updateContractResult()`가 result를
    교체하되 나머지 필드(`inquiryId`·`createdAt` 등)는 보존하는지, 존재하지 않는 id에는
    `undefined`를 반환하는지 검증하는 케이스 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npx eslint`(변경 파일 대상, 0 errors), `npm run build` 통과
  (`/quote/[token]/contract` 포함 기존 라우트 전부 정상 생성)
- `npx vitest run tests/contracts`(2 files, 17 tests 전부 통과, 신규 2개 포함)
- 로컬 dev 서버 + curl로 실제 API 왕복 검증: 계약서 레코드를 로컬 fs 스토어에 직접
  시딩(테스트 전용 fixture, 실제 AI 생성 아님) → `PATCH /api/contracts/:id`로 제목·계약
  금액·통화·VAT·개발 범위·기타 특약을 수정 → `GET /api/contracts/:id` 재조회로 저장된 값이
  정확히 반영됨을 확인 → 클라이언트/`WebsiteOrderRecord`/`shareToken`까지 함께 시딩해
  `GET /api/quote/public/:token`(의뢰자 공개 조회 API)을 호출한 결과에도 수정된 값이 그대로
  나타남을 확인(코드 변경 없이 공개 페이지에 반영됨을 실증) → `result` 필드 누락(400)·
  존재하지 않는 id(404)·비로그인 요청(401, 기존 RBAC 게이팅 정상 유지) 3가지 오류 경로 확인
  - **부수 발견(이번 범위 밖, 별도 태스크로 분리)**: 검증을 위해 로컬 계정을 만드는 과정에서
    `scripts/create-auth-user.cjs`가 fs 폴백 저장소에 `User[]`를 평면 배열로 쓰고 있는데,
    `lib/db/fsStore.ts`는 모든 컬렉션 파일이 `{id, data}[]` 형태여야 한다고 요구해(2026-09-13
    이전 세션에 문서화된 통일) 이 스크립트로 만든 계정은 로그인 시도 시 매번 500
    ("Cannot read properties of undefined (reading 'email')")으로 실패하는 기존 버그를
    재현·확인했다. 이번 계약서 편집 기능과는 무관해 별도 태스크로 분리해 제안만 하고 직접
    수정하지 않음
  - 이 실행 환경에는 브라우저 자동화 도구(Playwright)가 없어, 관리자 화면의 실제 입력 필드
    조작(타이핑·항목 추가/삭제 버튼 클릭)까지는 브라우저로 재현하지 못했다 — API 계층(PATCH가
    저장하는 정확한 값, 공개 페이지가 그 값을 그대로 읽는 것)까지만 실제 요청으로 검증했고,
    UI 코드 자체는 이미 동일 패턴으로 검증된 견적서 편집 화면(`/developer/estimates/[id]`)의
    구조를 그대로 재사용했다
  - 검증에 사용한 dev 서버·테스트 계정·시딩한 계약서/고객사/주문 레코드는 검증 후 전부
    종료·삭제(`/tmp` 하위 fs 폴백 데이터, git 미추적)

---

## 2026-09-13

### 추가 (Added)

- **`/developer/inquiries/[id]` — Kakao Link SDK 기반 "💬 카카오톡 공유" 버튼 추가**: 기존
  "🔗 링크 복사"·"문자로 공유"(SOLAPI) 두 채널은 카카오톡에 붙여넣어도 일반 링크 미리보기
  (Open Graph unfurl)만 뜨고 클릭 가능한 버튼이 없다는 한계가 있었다. 카카오톡 링크 미리보기
  자체는 `og:title`/`og:description`/`og:image` 3가지만 읽는 읽기 전용 렌더링이라 버튼을 넣을
  방법이 구조적으로 없고, 버튼이 있는 카드를 실제로 보내려면 Kakao Link SDK(발신자가 사이트에서
  직접 공유 버튼을 눌러야 함)나 카카오 알림톡(별도 채널·템플릿 승인 필요, 2026-09-13 이전 세션에서
  이미 이번 범위 밖으로 확인됨)이 필요함을 확인한 뒤 전자로 구현
  - `lib/kakao/share.ts`(신규) — 브라우저에서 Kakao JS SDK(`t1.kakaocdn.net`)를 동적으로 로드하고
    `Kakao.Share.sendDefault()`로 Feed 템플릿(제목·설명·이미지 + "바로가기" 버튼)을 연다.
    `lib/inquiries/slack.ts`·`lib/contact/email/providers/resend.ts`와 동일하게 새 npm 의존성
    없이 순수 `fetch`/DOM API만 사용. `NEXT_PUBLIC_KAKAO_JS_KEY` 미설정 시 SDK를 아예 로드하지
    않고 명확한 오류를 반환(다른 채널들의 "설정 안 됨" 처리와 동일한 원칙)
  - `app/developer/inquiries/[id]/page.tsx` — `handleKakaoShare()` 추가. 기존
    `handleCopyShareLink()`와 동일하게 `GET /api/website-orders/[id]/share-link`로 공유 링크를
    발급/재사용한 뒤, `shareQuoteLink()`에 회사명(`opengraph-image.tsx`와 동일한 "{회사명}
    프로젝트 문서" 제목 규칙)과 `${shareUrl}/opengraph-image`(기존 세그먼트 전용 OG 이미지,
    2026-09-13 이전 세션 구현)를 넘겨 카드 이미지로 재사용. 서버 API를 거치지 않으므로 실패해도
    링크 복사·SOLAPI 문자 공유에는 영향 없음
  - `.env.example` — `NEXT_PUBLIC_KAKAO_JS_KEY` 항목 추가, Kakao Developers 콘솔에서
    앱 생성·JavaScript 키 발급·Web 플랫폼 도메인 등록이 필요함을 명시(코드로 대신할 수 없는
    수동 설정 단계)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npx eslint lib/kakao/share.ts app/developer/inquiries/[id]/page.tsx`
  (0 errors), `npm run build` 통과(기존 라우트 전부 정상 생성, 회귀 없음)
- 이 실행 환경에는 실제 Kakao 앱 키가 없어(Kakao Developers 콘솔 계정 필요), 실제 카카오톡
  공유 시트가 열리고 버튼이 포함된 카드가 정상 발송되는 성공 경로는 검증하지 못했다 — SDK
  로드·초기화·`sendDefault()` 호출 인자 구성은 Kakao 공식 JS SDK 문서 스펙대로 작성했으나,
  실제 앱 키 발급 후 사용자가 직접 클릭해 확인 필요

---

## 2026-09-12

### 추가 (Added)

- **`apps/saseokchanmi-web` 신규 — 사색찬미한정식(파주 광탄 한정식 전문점) 공식 홈페이지**:
  사용자가 전달한 별도 기획서(`사색찬미한정식 Claude Code 개발용 홈페이지 기획서 & 화면
  스토리보드 v2`, .docx)를 기준으로 완전히 새로운 클라이언트 프로젝트를 구현. CNBIZ와 무관한
  별도 업체이므로 리포지토리 신규 프로젝트 추가 규칙(`apps/<project-name>/` 아래 생성,
  `apps/cnbiz-web/lib` 직접 import 금지, packages는 실제 중복 확인 전까지 승격하지 않음)에
  따라 별도 워크스페이스로 신설하고 `packages/ui`·`packages/layout-primitives`·
  `packages/utils`(프로젝트 무관 UI/레이아웃/유틸)만 재사용했다. `@cnbiz/design-system`은
  CNBIZ 블루 브랜드 컬러(#005BAC)가 하드코딩돼 있어 재사용하지 않고, 기획서 4장의 아이보리·
  베이지·브라운 톤을 이 앱 고유 CSS 변수로 직접 정의해 `@cnbiz/ui`의 Button/Card가 참조하는
  시맨틱 토큰(`--color-primary` 등)만 갈아끼웠다
  - Next.js 16 + React 19 + TypeScript + Tailwind 4 — `apps/cnbiz-web`과 동일한 툴체인
    구성(tsconfig가 루트 `tsconfig.base.json` 확장, eslint-config-next, `next dev -p 4100`으로
    포트 분리)
  - 페이지 10종(기획서 5장 사이트맵 그대로): `/`(Hero→Brand→Signature Menu→Food→Soul(솥밥)→
    Space→Occasion→Local→Tour→Review→Location→Final CTA 12개 스토리보드 섹션),
    `/about`·`/menu`·`/food`·`/space`·`/occasion`·`/paju`·`/review`·`/location`·`/reservation`
  - `lib/site-config.ts`·`lib/content.ts` — 기획서에 실제로 확정된 값(주소, 방문 목적 5종,
    파주 여행 명소 4곳, SEO 키워드 전략 8장 전체)만 사실로 채우고, 매장 확인이 필요한 값
    (전화번호·영업시간·라스트오더·휴무일·주차 조건·네이버 플레이스 URL·대표 메뉴명/가격·
    실제 고객 후기)은 지어내지 않고 `null` + `TodoBadge` 컴포넌트로 화면에 명시적으로
    노출(기획서 13장: "전화번호·주소·영업시간·가격 등 운영 정보를 임의로 추정하지 않는다").
    확정되면 이 두 파일만 수정하면 전 페이지에 반영되는 구조
  - `PhotoPlaceholder` 컴포넌트 — 실제 매장·음식 사진 수령 전까지 스톡 이미지로 대체하지
    않고 "사진 준비중" 라벨이 있는 자리표시자로 명시(기획서 13장 지침)
  - 예약 문의 기능 — `POST /api/reservation`(신규)이 서버 측 검증(`lib/reservation/
    validate.ts`, 이름·연락처·방문희망일·시간·인원)·허니팟(`company` 숨김 필드)·IP당
    10분 5회 rate limit(`lib/reservation/spam.ts`) 후 로컬 JSON(`lib/data/reservations.json`,
    git 미추적)에 접수 기록. 화면에는 "예약 확정이 아닌 예약 문의 접수"임을 명확히 표시하고
    전화 문의를 항상 대체 수단으로 함께 제공(기획서 11장)
  - Header(로고+nav+전화 아이콘)·MobileMenu(`@cnbiz/layout-primitives`의 `MobileDrawer`
    재사용)·Footer·모바일 하단 고정 CTA(전화/길찾기/예약, `md:hidden`)로 기획서 7장 모바일
    스토리보드 구현. 네이버 플레이스 URL 미확정 시 주소 기반 네이버 지도 검색 링크로 폴백
  - SEO — `app/sitemap.ts`(10개 페이지)·`app/robots.ts`, 페이지별 Metadata(canonical·
    keywords, 기획서 8장 키워드 그룹을 페이지 성격에 맞게 조합), 루트 레이아웃에 Restaurant
    JSON-LD(상호·주소 등 확인된 사실만 포함, 전화번호·영업시간은 미확정이라 생략)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과 — 10개 페이지 +
  `/api/reservation`(동적) + `/sitemap.xml` + `/robots.txt` 전부 정상 생성
- 프로덕션 빌드(`next start -p 4100`)로 실제 기동 후 10개 페이지 + sitemap.xml + robots.txt
  전부 curl로 200 확인
- 예약 문의 API 실제 호출로 3가지 경로 확인: 필수값 누락 시 400 + 필드별 오류 메시지,
  허니팟(`company`) 필드가 채워진 요청은 200을 반환하되 로컬 저장 건너뜀(실제로 저장 파일에
  기록되지 않음을 확인), 유효한 요청은 200 + 로컬 JSON에 정확한 내용으로 기록됨을 확인
- 검증에 사용한 프로덕션 서버·테스트 예약 데이터(`lib/data/reservations.json`)는 검증 후
  전부 종료·삭제
- `npm install`로 루트 `package-lock.json`에 신규 워크스페이스가 정상 등록됨을 확인
  (`npm ls --workspace=saseokchanmi-web`로 `@cnbiz/{ui,layout-primitives,utils}` 의존성 해석
  확인)

### 남은 작업 (매장 확인 필요, 사용자 확인 후 반영 예정)

- 전화번호·영업시간·라스트오더·휴무일·주차 조건·네이버 플레이스 URL(`lib/site-config.ts`의
  `CONTACT`)
- 대표 메뉴 3~5개의 실제 메뉴명·가격·사진(`lib/content.ts`의 `SIGNATURE_MENU`)
- 실제 매장·음식 사진 전반(`public/images/`, 현재 `PhotoPlaceholder`로 대체)
- 실제 고객 후기(`lib/content.ts`의 `REVIEWS`, 출처·사용 범위 확인 필요)
- 실제 도메인 확정(`saseokchanmi.com` 등 후보 중 1개) 후 `.env.local`의
  `NEXT_PUBLIC_SITE_URL` 설정
- 배포 대상(Vercel 등) 확정 및 Git Commit/Push는 리포지토리 정책상 사용자 승인 후 진행

---

## 2026-09-12 (2)

### 수정 (Fixed)

- **`/developer/design?inquiryId=...` — 의뢰와 무관한 시스템 전체의 최신 Design Plan이
  자동으로 표시되던 버그 수정**: 2026-09-12 이전 세션에서 "Design 시작" 버튼(의뢰 상세
  페이지)이 `?inquiryId=`로 이 화면에 진입하면 회사명·요구사항 등을 미리 채워주도록
  구현했으나, 실제로 새 의뢰(사색찬미한정식)로 시도해 보니 폼은 정확히 채워지는 반면 그
  아래 History·Requirement Analysis·Feature List·Site Map·User Flow·Screen List에는
  2026-09-07에 만든 완전히 무관한 "테스트"(미용실 예약 사이트) 기록이 그대로 나타나,
  마치 그것이 새 의뢰의 결과인 것처럼 보이는 문제를 실사용 중 발견(사용자 스크린샷으로
  재현 확인). 원인은 `app/developer/design/page.tsx`의 `loadPlans()`가 `?inquiryId=` 유무와
  무관하게 항상 시스템 전체에서 가장 최근에 생성된 Design Plan(`json.plans[0]`)을 자동
  선택하고, History 목록도 전체 목록을 그대로 나열하고 있었기 때문 — Design Plan 생성 시
  `input.projectId`에 연결된 의뢰 id가 이미 저장되고 있었음에도(`app/api/design/
  requirements/route.ts`) 이 화면이 그 값을 전혀 활용하지 않았다
  - `app/developer/design/page.tsx` — `loadPlans()`의 자동 선택과 History 목록 렌더링을
    `inquiryId`가 있을 때 `plan.input.projectId === inquiryId`로 필터링한 범위로 한정.
    의뢰와 무관하게(쿼리 파라미터 없이) 진입하는 기존 사용 방식은 그대로 전체 목록을
    보여줌(회귀 없음). 이 의뢰로 아직 생성된 기록이 없으면 "이 의뢰로 아직 생성된 Design
    Plan이 없습니다. 위에서 Generate를 눌러 만들어보세요."로 명확히 안내

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors — `loadPlans`가 `inquiryId`를
  참조하게 되며 새로 발생한 `react-hooks/exhaustive-deps` 경고 1건은 같은 파일의 기존
  관례(inquiryId는 진입 시 1회만 반영)와 동일한 사유로 `eslint-disable-next-line` 처리),
  `npm run build` 통과(변경 없음, 90여 개 라우트 정상 생성)
- `npx vitest run tests/design`(31 files, 260 tests 중 259 통과 — 실패 1건은
  `tests/design/review-registry.test.ts`의 같은 밀리초 `createdAt`/`updatedAt` 비교
  타이밍 플레이크로, `git stash`로 이번 변경을 제거한 상태에서도 동일하게 재현되어 무관함을
  확인. `docs/01_PMO/CHANGELOG.md`에 여러 차례 이미 문서화된 것과 동일 계열)
- 이 실행 환경에서는 실제 로그인 세션으로 재현 검증까지는 하지 못했다(개발 서버·로그인
  계정 구성 없이 코드 레벨로만 원인 규명·수정) — 사용자가 프로덕션(cnbiz.kr)에서 직접
  재확인 필요

---

## 2026-09-08 (5)

### 추가 (Added)

- **Website Builder v2 — Wireframe/Prototype 체인의 구조와 Content Engine의 실제 카피를 병합**:
  `DESIGN_AUTOMATION_MASTER.md` 12.4에서 문서화했던 간극("카피는 이 체인 어디에도 없다")을
  해소. 지금까지는 Wireframe Board에서 레이아웃(어떤 컴포넌트가 어디에 있는지)을 실제로
  편집해도, DesignDocument로 생성된 Hero·Card·Header·Footer에는 항상 동일한 하드코딩된
  한국어 placeholder 텍스트만 렌더링되고 있었다 — 업종·타겟 고객층과 무관하게 문구가 고정돼
  있어 실사용 가치가 제한적이었다
  - `packages/cli/src/website/design-content-enrichment.ts`(신규) — 순수 함수
    `enrichDesignDocumentWithContent(document, content, brand)`. `builder.ts`가 스캐폴딩
    과정에서 이미 생성해 둔 `SiteContent`(페이지별 실제 카피, 별도 AI 호출 없음)를 재사용해,
    DesignDocument의 각 `Component.props.sourceType`(Wireframe landmark 타입)을 기준으로
    Hero(headline/subheadline/ctaLabel)·Card(순서대로 features/values/items/plans/faq/blog
    소스에서 title/description으로 정규화)·Header/Navigation/Sidebar(brand를 logo로,
    DesignDocument 자신의 페이지 목록을 navItems로)·Footer(브랜드명이 포함된 저작권 문구)에
    실제 값을 주입한다. Table/Dashboard/Modal/Search/Pagination은 대응하는 SiteContent가
    없어 지어내지 않고 그대로 둔다
  - `packages/cli/src/website/builder.ts` — `designPages` 계산 시
    `options.designDocument`를 `applyDesignDocumentPages()`에 넘기기 전에 위 함수로 감싸도록
    변경(1줄 배선, 추가 AI 호출 없음)
  - `packages/cli/src/generators/react/tsx.ts` — Header/Navigation/Sidebar/Hero/Card/Footer
    렌더러가 `node.props`의 실제 값(logo/navItems/headline/subheadline/ctaLabel/title/
    description/text)을 우선 사용하고, 없을 때만 기존 하드코딩 placeholder로 폴백하도록 수정.
    Header/Navigation/Sidebar는 실제 `navItems`를 `<Link>` 태그로 렌더링(신규
    `renderNavItems()`)
  - **부수 발견·수정**: `SiteContent`에 페이지가 아닌 `seo` 키가 있어, enrichment의 페이지별
    switch문이 `packages/cli` 자체 tsconfig(루트 `tsc --noEmit`은 `packages/**`를 제외해
    걸러내지 못함) 기준으로는 exhaustive하지 않다는 컴파일 오류를 실제 `packages/cli`
    `npm run build` 실행 중 발견 — `PageContentKey`를 `Exclude<keyof SiteContent, "seo">`로
    좁혀 수정
  - 테스트(신규 8개): `tests/website/design-content-enrichment.test.ts` — 페이지별 Hero
    카피가 서로 다름, Card가 features 배열 순서대로 채워짐, FAQ(question/answer)·
    pricing(name/features) 등 서로 다른 모양의 콘텐츠가 동일한 Card{title,description}
    형태로 정규화됨, 콘텐츠 배열보다 Card가 많을 때 초과분은 그대로 유지됨, Header/
    Navigation/Sidebar가 동일한 brand·navItems를 받음, Footer가 브랜드명을 포함함, Table/
    Dashboard/Modal/Search/Pagination은 전혀 건드리지 않음, 입력 DesignDocument를
    mutate하지 않음(순수 함수) 검증

### 검증 (Verified)

- `npx vitest run tests/website/design-content-enrichment.test.ts`(8개 전부 통과),
  `npx vitest run tests/react-generator tests/website`(7 files/75 tests 전부 통과, 회귀 없음)
- 루트 `npx tsc --noEmit`(0 errors, 단 `packages/**`는 루트 tsconfig exclude 대상이라 이
  검사로는 실제 컴파일 오류를 못 잡음을 확인 — 아래 `packages/cli` 자체 빌드로 실제 검증)
- `packages/cli`에서 `npm run build`(자체 tsconfig 기준, 위 `seo` 키 exhaustiveness 오류를
  이 단계에서 실제로 재현·발견 후 수정, 재실행 시 0 errors)
- **실제 CLI End-to-End**: 치과(dental) 업종 DesignDocument(Header·Hero·Card 3개·Footer landmark
  포함)를 스크래치 디렉터리에 작성해 빌드된 CLI로 `ai website create --design-document` 실제
  실행 → 생성된 `app/page.tsx`에 실제 치과·타겟 고객층 기준 Hero 카피
  ("Bright Smile Dental E2E — dental clinic for local families")·3개 Card가 실제
  치과 사이트 타입의 feature 3종(Gentle Care/Modern Equipment/Experienced Dentists)으로
  채워짐·Header에 brand("Bright Smile")와 DesignDocument 자신의 페이지 목록에서 뽑은 nav
  항목·Footer에 브랜드명이 포함된 저작권 문구가 실제로 반영됨을 파일 내용으로 직접 확인
  → 생성된 프로젝트에서 `npm install` → `npx tsc --noEmit`(0 errors) → `npm run build`
  (Next.js 16, 18개 라우트 전부 정상 생성) 끝까지 실행해 실사용 가능한 결과물임을 확인
  - 검증 중 최초 스크래치 JSON에 유효하지 않은 `SectionType`("features")을 직접 입력해
    `<undefined>` 태그가 렌더링되는 것을 발견했으나, 실제 파이프라인
    (`claude-design-document-adapter.ts`)은 `SectionType`으로 타입이 고정된 키워드 매핑
    테이블에서만 값을 만들어내므로 이 경로로는 도달할 수 없는 테스트 스크립트 자체의
    오류였음을 코드로 확인(실제 시스템 결함 아님, 스크래치 JSON을 유효한 값으로 수정해 재검증)
  - 검증에 사용한 스크래치 DesignDocument·생성 프로젝트는 검증 후 전부 삭제

---

## 2026-09-12 (3)

### 수정 (Fixed)

- **`/developer/design`의 "Generate → Storyboard로 자동 이동" 버튼이 탭해도 반응이 없는 것처럼
  보이던 문제 — 진행 표시 부재 원인 발견·보강**: 사용자가 실제 프로덕션(cnbiz.kr)에서 의뢰
  연동으로 진입한 뒤 버튼을 눌러도 "안 눌러진다"고 보고. 코드를 추적한 결과 이 버튼 하나가
  Design Plan 생성(`POST /api/design/requirements`)과 Storyboard 생성
  (`POST /api/design/storyboard`) **두 번의 AI 호출을 순차로 체이닝**하고 있고, 각 호출은
  `packages/cli/src/providers/provider.ts`의 `DEFAULT_TIMEOUT_MS`(120초) 기준으로 최대 3회까지
  재시도할 수 있어(2026-08-09 (2)에서 큰 스키마 호출을 위해 상향된 값) 이론상 수 분간 응답이
  없을 수 있는 구조였다. 그 대기 시간 동안 화면에 보이는 변화는 버튼 문구가 "Generating..." →
  "Storyboard로 이어서 생성 중..."으로 바뀌는 것뿐이라, 특히 모바일 화면에서는 눈에 잘 띄지
  않아 "클릭이 안 먹힌다"로 오인되기 쉬웠다. 이 실행 환경에는 실제 AI Provider 키가 없어
  (`ANTHROPIC_API_KEY` 미설정) 이 정확한 지연 시간 자체는 재현하지 못했지만, 로컬 재현으로
  버튼이 실제로 두 개의 무거운 AI 생성 요청을 순차 실행한다는 코드 경로 자체는 확인했다
  - `apps/cnbiz-web/app/developer/design/page.tsx` — 생성 버튼에 회전 스피너 아이콘
    (`animate-spin`)을 추가하고, 생성 중(`isSubmitting`·`isAutoContinuing`)에는 버튼 아래에
    "AI가 실제로 내용을 생성하는 중이라 최대 1~2분 정도 걸릴 수 있습니다 ... 버튼을 여러 번
    누르지 않아도 됩니다" 안내 문구를 표시. 기존에도 `isSubmitting`/`isAutoContinuing` 동안
    버튼이 이미 비활성화(disabled)되어 중복 클릭 자체는 안전했으나, 그 사실이 화면에 드러나지
    않았던 것을 보강

### 검증 (Verified)

- 로컬 dev 서버(`ANTHROPIC_API_KEY` 미설정, 결정론적 폴백 경로)로 developer 계정 로그인 →
  실제 Inquiry 생성(회사명 "사색찬미한정식") → `POST /api/design/requirements`를 버튼이
  보내는 것과 동일한 payload(`projectId` 포함)로 직접 호출해 0.47초 만에 정상 응답됨을 확인
  (이 폴백 경로 자체는 빠르므로, 실제 AI 경로에서만 재현되는 지연 문제라는 점을 재확인)
- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과(변경 없음,
  기존 라우트 전부 정상 생성)
- **미해결로 남긴 부분**: Vercel 함수 자체의 실행 시간 제한(`maxDuration` 미설정, 플랜별 상한이
  달라 임의로 값을 정하면 배포 자체가 실패할 위험이 있어 이번 범위에서 건드리지 않음)이 실제로
  두 번째(Storyboard) 호출 도중 요청을 강제 종료시키고 있는지는 이 환경에서 확인하지 못했다.
  이번 수정 이후에도 "버튼이 안 눌린다"는 현상이 재현되면 Vercel 플랜의 함수 실행 시간
  상한을 확인해 `export const maxDuration`을 라우트에 명시하는 후속 조치가 필요할 수 있다.

### 추가 (Added)

- **`docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`에 Cross-Phase Data Flow Reference(12번 섹션)
  추가**: 기존 1~11번 섹션은 각 Phase가 "무엇을 만들었는지"는 기록하지만 Phase 사이에서
  데이터가 실제로 어떻게 넘어가는지는 코드에만 흩어져 있었다. 그 결과 같은 종류의 문제
  (DesignDocument가 실제로는 코드에 반영되지 않음)가 2026-08-07과 2026-09-08 두 번에 걸쳐
  각각 다른 이유로 재발했고, 둘 다 "어느 Adapter가 무엇을 채우는지"를 코드에서 직접 다시
  추적해야 했다(추천 3개 중 3번 항목). 이번에 추적한 결과를 정리해 세 번째 재조사를 막는다
  - Wireframe→코드까지 실제 코드 생성으로 이어지는 두 개의 독립 경로(`/developer/websites`
    빠른 생성 vs `/developer/design/website` Phase 9 전체 체인)를 표로 비교
  - `pages[].sections`가 항상 빈 배열인 `wireframeToDesignDocument()`와, Prototype 생성을
    거쳐야만 실제로 채워지는 `prototypeToDesignDocument()`의 차이를 다이어그램으로 정리
    (2026-09-08 (2)에서 이 경계를 직접 코드로 추적했던 내용)
  - `node.sourceType`(표준 18종 타입)과 `node.props.sourceType`(원래 Wireframe 랜드마크
    타입) 두 값의 이름 충돌을 명시적으로 문서화(2026-09-08 (1)·(3)에서 발견한 버그의 근본 원인)
  - Wireframe/Prototype 체인 어디에도 실제 마케팅 카피가 없고, Website Builder의 Content
    Engine과 Design 체인이 아직 병합되지 않은 상태임을 명시
  - 빠르게 찾기용 파일 지도 표 추가

### 검증 (Verified)

- 문서 전용 변경 — `npx tsc --noEmit`·`npm run lint`·`npx vitest run` 재실행 불필요(변경 없음
  확인용으로 1회 재확인, 전부 통과). 문서에 언급한 모든 파일 경로가 실제로 존재하는지
  확인(`lib/design/{wireframe,prototype-document-adapter,claude-design-document-adapter,
  website-build-document-adapter}.ts`·`packages/cli/src/website/design-pages.ts`·
  `packages/cli/src/generators/react/tsx.ts`·`tests/react-generator/
  typecheck-generated-pages.test.ts` 전부 존재 확인)
- CI의 "Validate Documentation" 체크(`.github/workflows/docs.yml`)는 필수 README 존재 여부·
  빈 마크다운 파일만 검사해 이번 변경과 무관함을 확인(로컬에서 동일 로직 재확인)

---

## 2026-09-08 (3)

### 추가 (Added)

- **React Generator — Wireframe 13종 랜드마크에 실제 마크업 렌더러 추가(빈 상자 문제 해결)**:
  Website Builder 마법사(2026-09-08 (2))로 Wireframe 레이아웃을 실제 코드에 반영하는 경로를
  연결한 뒤 실제로 생성해보니, Header/Hero/Footer 등 랜드마크가 전부
  `<div data-source-type="Header" />`처럼 **빈 상자**로만 나왔다 — 구조(어떤 컴포넌트가 몇 번째
  순서로 들어가는지)는 Wireframe 편집이 정확히 반영되지만, 눈에 보이는 결과물이 없어 실제
  개발 체감 효과가 제한적이었다(추천 3개 중 2번 항목). 원인은 Wireframe의 13종 랜드마크
  팔레트(Header/Navigation/Sidebar/Hero/Card/Form/Table/Dashboard/Footer/Modal/Button/Search/
  Pagination)가 표준 DesignComponentType(18종, UI 원자 단위)에 매핑될 때 상당수가 뭉뚱그려
  `"container"` 하나로 collapse되고(`claude-design-document-adapter.ts`의
  `WIREFRAME_TO_DESIGN_COMPONENT`), React Generator에는 애초에 `"container"`용 실제 렌더러가
  없어(`<div>` 태그만 배정, 콘텐츠는 없음) 전부 `renderGeneric()`의 빈 상자로 떨어졌기 때문이다.
  Wireframe/Prototype 단계는 마케팅 카피 자체를 갖고 있지 않으므로(그건 별도의 Content Engine
  영역), 이번 수정은 "AI가 만든 진짜 문구"가 아니라 실제로 그 랜드마크처럼 **보이는 구조 +
  플레이스홀더 문구**를 채우는 것까지가 범위다
  - `packages/cli/src/generators/react/tsx.ts` — Header/Navigation/Sidebar/Hero/Card/Table/
    Dashboard/Footer/Modal/Search/Pagination 11종(Button·Form은 이미 전용 렌더러가 있어 제외)에
    각각 실제 시맨틱 태그(`<header>`/`<nav>`/`<aside>`/`<footer>` 등) + Tailwind 마크업 +
    한국어 플레이스홀더를 반환하는 전용 렌더러 추가. `renderComponent()`가 이제
    `node.props.sourceType`(2026-09-08 (2)에서 `data-source-type`으로 안전하게 보존해 둔 원래
    Wireframe 랜드마크 타입)을 먼저 확인해 11종 중 하나면 전용 렌더러로, 아니면 기존
    `node.sourceType`(표준 DesignComponentType) 기준 switch로 그대로 폴백한다 — Wireframe이
    아닌 다른 경로로 만들어진 DesignDocument(이 prop이 애초에 없음)는 동작이 전혀 바뀌지 않는다
  - 테스트(신규 1개, 기존 1개 보강): `tests/react-generator/typecheck-generated-pages.test.ts`에
    실제 Wireframe→Prototype→DesignDocument 체인이 만드는 것과 동일한 모양(11종 랜드마크,
    `props: {sourceType: <랜드마크>}` 하나뿐)의 페이지를 실제로 렌더링해 (1) 11종 전부 자기
    태그로 렌더링되고 빈 `<div data-source-type=.../>`로 떨어지지 않는지, (2) 실제 `tsc`로
    0 errors인지 검증하는 케이스 추가. 기존 "모든 ComponentType" 테스트의 하드코딩된 추적값을
    `"Header"`(이번에 새로 인식되는 랜드마크 키워드가 되어버려 의도와 다르게 전부 Header
    렌더러로 우회되던 것을 발견)에서 `"Untracked"`로 교체해 원래 의도(임의 추적값 → 안전한
    data-* passthrough)만 검증하도록 정정

### 검증 (Verified)

- `npx tsc --noEmit`·`npm run lint`(0 errors), `npx vitest run`(루트 173 tests 전부 통과, 신규
  1개 포함)
- **버그 재현 방지 확인**: 하드코딩 추적값을 고치지 않고 뒀다면 "모든 ComponentType" 테스트의
  18개 컴포넌트가 전부 실수로 Header 렌더러로 우회되어 테스트가 원래 검증하려던 것(범용
  안전망)을 더 이상 검증하지 못했을 것 — 실제로 이 상태를 만들어 재현한 뒤 값을 바꿔 수정
- **실제 생성 → 시각 확인까지 전 구간 재검증**: `packages/cli` 재빌드 후 dev 서버 + Playwright로
  Website Builder 마법사(2026-09-08 (2)) 전체 재실행(치과 사이트) → 생성된 프로젝트의
  `app/page.tsx`에 `<header>`(로고 + 메뉴 1/2/3) → `<div>`(Hero: 제목 "핵심 메시지를
  입력하세요" + 부제 + "자세히 보기" 버튼) → `<footer>`(저작권 문구) 순으로 실제 마크업이
  들어감을 소스 코드로 확인 → `npm install && npx tsc --noEmit`(0 errors) → `next build`
  (18개 라우트 정상 생성) → **`next start`로 실제 기동해 브라우저 스크린샷 촬영**, 이전에는
  완전히 빈 공백이었을 자리에 로고·내비게이션·Hero 제목/부제/버튼·Footer 저작권 문구가 실제로
  화면에 렌더링됨을 육안으로 확인
  - 검증에 사용한 dev/prod 서버·QA 전용 계정·Playwright 임시 스크립트·생성된 테스트 프로젝트
    (`/tmp/ai-business-os-cli/cli-cwd/qa-landmark-dental`)는 검증 후 전부 종료·삭제

---

## 2026-09-08 (2)

### 추가 (Added)

- **Website Builder(11개 템플릿 자동생성)에 Storyboard/Wireframe 단계 자동 삽입 + Wireframe Board
  재사용**: `/developer/websites`("11개 템플릿 자동생성" 빠른 경로)와 Design Automation 전체
  체인(Storyboard→...→Website Build)이 지금까지 완전히 분리된 두 파이프라인이었고, 빠른 경로는
  Wireframe을 전혀 참조하지 않아 "실제 개발에서 쓰려면 레이아웃 스토리보드가 반영돼야 한다"는
  요청에 따라 연결했다. "생성" 버튼을 누르면 이제 (1) 입력값으로 Design Plan·Storyboard·
  Wireframe을 자동 생성하고 (2) 오늘 추가한 Wireframe Board(2026-09-08 (1))를 그대로 재사용해
  화면 구성을 그 자리에서 편집한 뒤 (3) "생성 시작"을 누르면 그 레이아웃이 실제 생성 코드에
  반영된다. Design Automation 전체 체인(Prototype/Claude Design/Review 승인 게이트)은 거치지
  않는다 — 빠른 경로의 목적에 맞게 Wireframe 편집 결과만 최소 경유로 코드에 꽂아 넣는다
  - `app/api/websites/route.ts` — `POST` 바디에 선택적 `wireframeId` 추가. 있으면 해당
    Wireframe으로 Prototype을 생성(`generatePrototype()`)한 뒤
    `prototypeToDesignDocument()`(Phase 6 Adapter)로 실제 `pages[].sections`가 채워진
    DesignDocument를 만들어 임시 파일로 CLI에 `--design-document`로 전달한다.
    `wireframeToDesignDocument()`(Phase 4 Adapter) 하나만으로는 `pages[].sections`가 항상 빈
    배열이라(Prototype을 거쳐야 실제 컴포넌트 구성이 채워짐, `claude-design-document-adapter.ts`
    참고) 이 경로에서는 쓰지 않는다. `wireframeId`가 없으면 기존 동작과 완전히 동일(하위 호환).
    응답에 `designPageCount`/`designPageTotal` 추가 — "몇 개 페이지 중 몇 개가 실제로 반영됐는지"를
    호출자가 확인할 수 있게 함(Phase 9 라우트의 기존 정직성 원칙과 동일)
  - `app/developer/websites/page.tsx` — 기존 단일 폼을 2단계 마법사로 재구성. 1단계는 기존 입력
    필드 그대로(신규 필드 없음, requirements는 businessType/audience로 결정론적으로 조립),
    "다음: 스토리보드 생성" 클릭 시 `/api/design/requirements`→`/api/design/storyboard`→
    `/api/design/wireframe`를 순서대로 호출해 자동 생성. 2단계는 화면별로
    `WireframeBoardView`(오늘 만든 컴포넌트, 그대로 import해 재사용 — 새 편집 UI를 따로 만들지
    않음)를 보여주고, "생성 시작" 클릭 시 편집 내용을 PATCH로 먼저 저장한 뒤
    `wireframeId`를 포함해 `/api/websites`를 호출

### 수정 (Fixed)

- **React Generator — DesignDocument의 임의 `Component.props` 키가 유효하지 않은 JSX 속성으로
  그대로 새어나가 생성된 페이지가 컴파일조차 되지 않던 버그 발견·수정**: 위 기능을 실제로 끝까지
  실행해(Wireframe 편집 → 생성 → 생성된 프로젝트에서 직접 `npx tsc --noEmit`) 검증하는 과정에서
  실제로 재현했다 — `claude-design-document-adapter.ts`가 원래 Wireframe 타입 정보를 보존하려고
  모든 컴포넌트에 `props: { sourceType: wireframeType }`(예: `"Header"`)를 붙이는데,
  `packages/cli/src/generators/react/tsx.ts`의 `renderGeneric()`(card/container/grid 등
  버튼·이미지·네비·폼이 아닌 모든 컴포넌트가 여기로 옴)이 이 `sourceType`을
  `<div sourceType={"Header"} />`처럼 그대로 JSX 속성명으로 박아 넣어, 생성된 프로젝트에서
  `tsc`가 "Property 'sourceType' does not exist on type ... HTMLDivElement" 오류로 실패했다.
  `sourceType`에 국한된 문제가 아니라 `passthroughAttrs()` 자체가 DesignDocument의 임의
  `Component.props` 키를 유효한 HTML 속성명이라고 가정하고 그대로 방출하는 구조적 결함이었다
  (다른 Adapter가 앞으로 다른 임의 키를 추가해도 동일하게 재발할 수 있었음). 지금까지 아무도
  발견하지 못했던 이유는 이전 검증들이 전부 `--design-document` 없이(2026-08-07 검증) 또는
  `designPageCount > 0`만 확인하고(Phase 9 라우트) `sections`가 실제로 채워진 상태에서 생성된
  프로젝트를 직접 `tsc`로 빌드해 본 적이 없었기 때문으로 보인다
  - `packages/cli/src/generators/react/tsx.ts` — `passthroughAttrs()`가 모든 통과 속성 키를
    `data-*`(camelCase→kebab-case 변환, 예: `sourceType`→`data-source-type`)로 네임스페이스하도록
    수정. HTML은 `data-*` 접두사가 붙은 속성은 임의의 이름을 허용하므로, Adapter가 앞으로 어떤
    키를 추가해도 다시 깨지지 않는다
  - 테스트(신규 1개): `tests/react-generator/react-generator.test.ts`에 실제 버그 재현 조건
    (`type: "card"`, `props: { sourceType: "Header" }`)으로 렌더링한 TSX가 `data-source-type`
    속성을 쓰고 원래의 유효하지 않은 `sourceType=` 속성은 쓰지 않는지 검증하는 케이스 추가

### 검증 (Verified)

- `npx tsc --noEmit`(루트 + `apps/cnbiz-web`, 0 errors), `npm run lint`(루트 + `apps/cnbiz-web`,
  0 errors), `apps/cnbiz-web`의 `npm run build` 통과(`/api/websites` 포함 기존 라우트 전부 정상
  생성)
- `npx vitest run`(루트 171 tests 전부 통과, 신규 1개 포함) · `apps/cnbiz-web`의
  `npx vitest run`(781 tests, 신규 실패 0건 — 실패 5건은 `tests/ai/bridge.test.ts`의 기존
  타이밍/환경 플레이크로, `git stash`로 이번 변경을 전부 제거한 상태에서도 동일하게 재현되어
  무관함을 확인)
- **실제 dev 서버 + Playwright로 마법사 전체 실행**: developer 계정 로그인 → `/developer/websites`
  1단계 폼 입력("QA Wizard Dental", dental clinic, local families) → "다음: 스토리보드 생성" →
  자동으로 Design Plan→Storyboard→Wireframe 생성되어 2단계(Wireframe Board, 12개 섹션 블록)로
  전환됨을 확인 → "생성 시작" 클릭 → `POST /api/websites`가 200과 함께
  `designPageTotal:4, designPageCount:4`(4개 페이지 전부 Wireframe 레이아웃이 반영됨) 반환,
  `website.status:"Success"` 확인, 콘솔/페이지 에러 0건
  - **생성된 실제 코드를 직접 열어 확인**: 홈 페이지가 `<div data-source-type={"Header"} />`
    처럼 Wireframe에서 편집한 컴포넌트 구성(Header/Hero/Footer 등)을 실제로 반영하고 있음을
    확인(수정 전에는 `sourceType={"Header"}`로 무효한 속성이었던 것과 동일 지점)
  - **버그 재현→수정 확인의 실측 절차**: 수정 전 커밋 상태로 동일 시나리오를 실행해 생성된
    프로젝트에서 `npm install && npx tsc --noEmit` 실행 → `app/page.tsx`·`app/about/page.tsx`
    등 5개 파일에서 실제로 `TS2322: Property 'sourceType' does not exist` 컴파일 오류 재현 →
    `packages/cli`를 수정 후 재빌드(`npm run build`, `dist/generators/react/tsx.js`에 수정
    반영 확인) → 동일 시나리오 재실행 → `tsc --noEmit` 0 errors → `npm run build`(Next.js
    프로덕션 빌드)까지 실행해 18개 라우트 전부 정상 생성됨을 확인
  - 검증에 사용한 dev 서버·QA 전용 계정·Playwright 임시 스크립트·생성된 테스트 프로젝트
    (`/tmp/ai-business-os-cli/cli-cwd/qa-wizard-dental`)는 검증 후 전부 종료·삭제

---

## 2026-09-08

### 추가 (Added)

- **Design Automation Phase 3(Wireframe) — 시각적 미리보기 + 기본 편집 기능(Wireframe Board)
  추가**: 지금까지 Wireframe 화면(`/developer/design/wireframe`)은 AI/결정론적 기본값이 만든
  레이아웃 JSON을 텍스트 표로만 보여줬다 — 실제로 어떻게 생겼는지 감이 오지 않아 Phase 9
  (Website Build) 코드 생성 이후에야 눈으로 확인하고 되돌아가 고치는 식이었다. "cnbiz.kr
  자동생성이 스토리보드/레이아웃 디자인 편집까지 지원해야 개발 정확도·시간이 단축될 것 같다"는
  요청에 따라, 화면별 섹션 구성을 실제 화면처럼 보이는 박스 레이아웃으로 렌더링하고 그 자리에서
  순서 변경·추가·삭제·구성 컴포넌트 수정까지 할 수 있게 했다. 드래그앤드롭 자유 배치(좌표 기반)는
  이번 범위가 아니다 — Phase 3가 이미 갖고 있는 "섹션 목록 + 순서 + 컴포넌트 구성" 데이터를
  시각화하고 그 데이터를 직접 편집하는 것이다(1세션 내 완료 가능한 범위로 사용자와 합의 후 진행)
  - `components/developer/design/WireframeBoardView.tsx`(신규) — Desktop/Tablet/Mobile 탭별로
    섹션을 세로로 쌓인 블록(컴포넌트 조합에 따라 높이가 다르게 보이는 시각적 힌트 포함)으로
    렌더링. 블록마다 위/아래 이동·편집·삭제 버튼, 편집 모드에서는 이름·설명 인라인 수정과 13종
    컴포넌트 팔레트(Header/Navigation/Sidebar/Hero/Card/Form/Table/Dashboard/Footer/Modal/
    Button/Search/Pagination) 중 추가/제거 가능. 이 컴포넌트는 Client Component인데
    `lib/design/wireframe.ts`(서버 전용 registry, 내부적으로 `fs` 사용)에서 타입만
    `import type`으로 가져오고(런타임에 완전히 지워져 번들에 포함되지 않음), 값인
    `COMPONENT_TYPES`는 같은 13종 팔레트를 로컬에 복제해 사용 — 처음에는 값까지 그대로
    import했다가 `next build`가 클라이언트 번들에 `fs`를 끌어들여 실패하는 것을 실제로 재현하고
    수정했다
  - `lib/design/wireframe.ts` — `updateWireframeContent(id, content)` 신규 추가. 관리자가
    Wireframe Board에서 고친 결과(`content` 전체)를 그대로 저장한다(부분 patch 아님 — 클라이언트가
    항상 서버가 내려준 원본을 들고 있다가 일부만 고쳐 보내므로 병합 로직 불필요)
  - `app/api/design/wireframe/[id]/route.ts` — `PATCH` 핸들러 신규 추가(`{ content }` 받아
    `updateWireframeContent()` 호출, `design.wireframe.edit` Audit 기록). 저장된 편집 결과는
    이후 Prototype(`lib/design/prototype-document-adapter.ts`)·Figma Export
    (`lib/design/figma-generator.ts`)·Design Sync(`lib/design/design-sync-engine.ts`)가 전부
    `wireframe.content.layouts`를 직접 다시 읽으므로, 여기서 고친 내용이 이후 Phase에 실제로
    반영된다(그냥 화면 장식이 아니라 파이프라인에 실제 영향을 주는 편집)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.wireframe.edit"` 추가,
    `app/developer/{audit-log,errors}/page.tsx` 라벨/톤 갱신(필터 목록은 `ACTION_LABELS`에서
    자동 파생되는 기존 구조라 별도 수정 불필요)
  - `app/developer/design/wireframe/page.tsx` — "✎ 레이아웃 편집" 버튼으로 편집 모드 진입,
    편집 중에는 기존 읽기 전용 표 대신 `WireframeBoardView`를 보여주고 "레이아웃 저장"/"취소"
    버튼 제공. 저장 성공 시 로컬 목록을 서버 응답으로 교체, 다른 Wireframe 선택·재생성 시 편집
    상태 자동 초기화
  - 테스트(신규 2개): `tests/design/wireframe-registry.test.ts`에
    `updateWireframeContent()`가 content를 교체하되 `simulated`/`provider`/`createdAt`(생성
    이력)은 그대로 보존하는지, 존재하지 않는 id에는 `null`을 반환하고 새 레코드를 만들지
    않는지 검증하는 케이스 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과(신규
  `PATCH /api/design/wireframe/[id]` 포함 기존 라우트 전부 정상 생성 — 클라이언트 번들에 `fs`가
  끌려 들어가 빌드가 깨졌던 문제를 실제로 재현한 뒤 타입 전용 import로 수정해 재확인)
- `npx vitest run tests/design tests/auth/rbac.test.ts`(299 tests, 신규 2개 포함 — 신규 실패
  0건. 실패 1건은 `tests/design/review-registry.test.ts`의 같은 밀리초 충돌
  타이밍 플레이크(2026-08-26 (8)에 이미 문서화된 것과 동일 계열)로 이번 변경과 무관함을 확인)
- 검증 전용 임시 계정(developer role)으로 dev 서버를 실제로 띄워 Playwright로 전체 플로우 실행:
  Design Plan → Storyboard → Wireframe 생성 → "레이아웃 편집" 클릭 → "+ 섹션 추가"로 새 섹션
  추가 → 이름을 실제 한글로 수정 → "+ Hero" 클릭으로 컴포넌트 칩 추가 → "위로 이동" 클릭 →
  "레이아웃 저장" 클릭 → `PATCH /api/design/wireframe/:id` 200(`success:true`) 확인 → 읽기
  전용 화면에 수정한 섹션 이름이 정상 반영됨을 확인 → **페이지를 완전히 새로고침한 뒤에도
  수정 내용이 그대로 남아있음을 확인**(클라이언트 상태가 아니라 서버에 실제로 영구 저장됐음을
  검증) → `GET /api/audit?action=design.wireframe.edit`에 actor(로그인 계정 이메일)·detail이
  정확히 기록됨을 확인, 콘솔/페이지 에러 0건
  - 검증에 사용한 dev 서버·QA 전용 계정·Playwright 임시 스크립트·로컬 fs 데이터(`/tmp/cnbiz-web/data`)는
    검증 후 전부 종료·삭제

---

## 2026-09-07

### 추가 (Added)

- **`apps/lecture-auto-editor` 신규 — 영어 지문 강의 촬영본 자동 컷편집·줌인 CLI 도구**:
  촬영 원본 영상 하나를 넣으면 컷편집(침묵 제거 + "다시 할게요" 류 재촬영 문구 감지 후
  이전 시도 제거) + 설명 구간 줌인(구간 길이에 비례한 punch-in, `--follow-face` 시 얼굴
  위치로 중심 보정) + 자연어 지시 기반 재수정까지 지원. 영어 지문 수백 개를 동일한 흐름으로
  반복 처리해야 하는 실사용 요구에 맞춰 `batch` 명령으로 폴더 전체를 일괄 처리하도록 구현.
  CNBIZ 홈페이지(`apps/cnbiz-web`)와는 완전히 독립된 별도 앱이며, 웹사이트 코드를 참조하지
  않고 Python으로 동작하는 로컬 CLI 도구다(리포지토리 규칙에 따라 `apps/<project-name>/`
  아래 신규 생성, `apps/cnbiz-web/lib` 등 기존 프로젝트를 import하지 않음)
  - `src/lecture_editor/transcribe.py` — faster-whisper로 단어 단위 타임스탬프 추출
  - `src/lecture_editor/cutdetect.py` — 발화 구간 사이 침묵을 자동 제거(별도 로직 없이
    keep 구간만 이어붙이는 방식), 재촬영 트리거 문구를 단어 시퀀스 단위로 정확히 찾아
    해당 발화 구간에 다른 정상 설명이 이어 붙어 있어도 트리거 부분만 골라 잘라내도록 구현
  - `src/lecture_editor/zoom.py`·`facetrack.py` — 구간 길이 기반 줌 강도 자동 배정,
    OpenCV Haar Cascade로 얼굴 위치 감지(얼굴 못 찾으면 화면 중앙으로 안전 폴백)
  - `src/lecture_editor/render.py` — ffmpeg로 실제 렌더링. 시간에 따라 배율이 바뀌는 줌은
    `crop` 필터의 `w`/`h`가 최초 1회만 평가되어(프레임별 재계산 불가) 쓸 수 없음을 실제
    렌더링 테스트로 확인 후, 원래 정지 이미지용인 `zoompan` 필터를 `d=1`(입력 프레임 1개당
    출력 1개)로 동영상에 적용하는 방식으로 구현
  - `src/lecture_editor/revise.py` — 자연어 지시를 Claude에게 EDL 전체 재작성이 아닌 작은
    operation 목록(`set_action`/`set_zoom`/`extend`/`note`)으로만 받아 코드가 직접 적용 —
    모델이 타임스탬프를 잘못 옮겨 적어 구간이 누락될 위험을 구조적으로 차단
  - `src/lecture_editor/cli.py` — `analyze`/`render`/`revise`/`full`/`batch` 5개 명령
  - 테스트(신규 21개): `tests/test_{cutdetect,edl,zoom,revise,cli_revise}.py`

### 검증 (Verified)

- `python -m pytest tests`(21/21 통과) — 컷 판정 로직 검증 중 재촬영 문구와 그 뒤 정상
  설명이 발화 간격 없이 바로 이어지면 트리거 감지가 문구 뒤 좋은 내용까지 통째로 잘라내는
  실제 버그를 재현해 발견, 트리거 단어 구간 경계에서 강제로 발화를 분리하도록 수정 후
  재검증(수정 전 테스트 실패 → 수정 후 통과 확인)
- 실제 ffmpeg(6.1.1)로 합성 테스트 영상(`testsrc`+`sine`)을 만들어 컷+줌+합치기 렌더링을
  직접 실행해 확인 — 이 과정에서 `crop` 필터의 `eval` 옵션이 이 버전에 존재하지 않음, `w`/`h`
  표현식이 `t`를 지원하지 않아 시간에 따른 줌이 불가능함을 실제 실행 오류로 발견해 `zoompan`
  필터로 교체 후 재검증. 얼굴 추적 경로도 렌더링까지 정상 동작함을 확인(합성 영상이라 실제
  얼굴은 없어 "찾지 못함 → 중앙 폴백" 경로로 확인)
- `opencv-python-headless` 5.0.0에서 얼굴 추적에 쓰는 `CascadeClassifier`가 아예 빠져 있음을
  실제 설치·재현으로 발견, `requirements.txt`/`pyproject.toml`을 `<5.0.0`으로 고정 후 4.x로
  재설치해 정상 동작 확인
  - `faster-whisper`의 `WhisperModel.transcribe()` 실제 시그니처·`Word`/`TranscriptionInfo`
    필드명을 설치된 라이브러리 소스와 직접 대조해 `word_timestamps`/`vad_filter`/
    `vad_parameters` 인자와 `w.word`/`w.start`/`w.end`/`w.probability` 필드 사용이 일치함을
    확인 — 다만 실제 Whisper 모델 다운로드·음성 인식 실행 자체는 이 세션 환경의 네트워크
    정책이 huggingface.co를 차단하고 있어(egress allowlist) 여기서는 실행하지 못했고, 인터넷이
    되는 사용자 환경에서 별도 확인이 필요함을 정직하게 남김
  - CLI의 `render`/`revise` 명령이 실제로 EDL 파일을 읽고, 백업(.bak) 생성 후 저장하고,
    검토용 텍스트(review.txt)를 재생성하는지까지 `click.testing.CliRunner`로 확인
    (`revise`는 `_call_claude`만 가짜 응답으로 대체해 네트워크 없이 검증)

---

## 2026-08-26 (8)

### 수정 (Fixed)

- **Audit Log 화면 — 상세(detail) 텍스트가 한 글자씩 세로로 쪼개져 렌더링되던 레이아웃 버그
  수정**: `/developer/audit-log`·`/developer/errors` 두 화면 모두, 카드 한 줄에 타임스탬프
  (`w-44`)·액션 배지(`w-40`)·담당자(`w-48`) 등 고정 폭 칸 여러 개를 나열하고 남는 공간만
  `flex-1 break-all`로 detail 텍스트에 배정하는 구조였다. 뷰포트 폭이 `sm`(640px) 브레이크
  포인트를 살짝 넘는 실사용 환경(사용자가 실제로 겪은 케이스)에서는 고정 폭 칸들만으로 이미
  대부분의 폭을 다 써버려 detail에 남는 공간이 몇 픽셀뿐이었고, `break-all`이 그 좁은 폭에
  맞춰 글자 하나마다 줄바꿈을 강제해 텍스트가 세로로 한 글자씩 늘어서 보였다(사용자가 여러 화면
  캡처로 실제 재현 확인)
  - `apps/cnbiz-web/app/developer/audit-log/page.tsx`·`apps/cnbiz-web/app/developer/errors/page.tsx`
    — 카드 레이아웃을 "메타데이터(타임스탬프·액션 배지·담당자·성공배지)는 `flex-wrap`으로 위
    한 줄, detail 텍스트는 항상 카드 전체 폭을 쓰는 별도 줄"로 재구성. 고정 폭(`w-44`/`w-40`/
    `w-48`) 대신 각 항목이 자기 내용만큼만 차지하도록 하고, `break-all`(모든 글자 경계에서
    강제 줄바꿈)은 꼭 필요한 경우(URL처럼 공백 없는 긴 문자열)에만 개입하는 `break-words`로
    교체
- **Audit Log 화면 — 필터 칩 목록이 오래전부터 최근 추가된 액션 13개를 누락하고 있던 버그
  수정**: `FILTERS` 배열이 `ACTION_LABELS`와 별도로 손으로 유지되는 하드코딩 목록이었는데,
  지난 여러 세션에 걸쳐 `ACTION_LABELS`에는 새 액션(`launchRequest.generate`·
  `inquiry.notify_admin`·`inquiry.notify_admin_slack`·`inquiry.notify_admin_solapi`·
  `customer.login` 등 13개)이 추가될 때마다 `FILTERS`는 갱신되지 않아, 정작 사용자가 오늘
  추가한 이메일/Slack/SOLAPI 알림 액션들을 필터로 찾을 방법이 없었다(사용자가 SOLAPI 알림
  발송 여부를 확인하려다 겪은 문제)
  - `apps/cnbiz-web/app/developer/audit-log/page.tsx` — `FILTERS`를 `Object.keys(ACTION_LABELS)`에서
    자동으로 생성하도록 변경해, 앞으로 `ACTION_LABELS`에 액션을 추가하기만 하면 필터 칩도
    항상 함께 생긴다(두 목록이 다시 어긋날 수 없음)
- **Audit Log 조회 순서가 실제 시간순과 다르게 뒤죽박죽으로 보이던 버그 수정**: `listAuditEvents()`가
  `store.list()`가 반환하는 배열 순서를 그대로 뒤집어(`reverse()`) "최신순"으로 취급하고
  있었는데, 프로덕션이 쓰는 `lib/db/supabaseStore.ts`의 `list()`는 `ORDER BY` 없이
  `SELECT`만 하므로 Postgres가 실제로 어떤 순서로 행을 반환할지 보장되지 않는다 — 삽입 순서와
  무관한 순서가 나올 수 있어, 사용자가 화면에서 본 것처럼 오래된 로그인 기록과 방금 생긴 알림
  기록이 뒤섞여 표시될 수 있었다
  - `apps/cnbiz-web/lib/audit/log.ts` — `listAuditEvents()`가 `store.list()`의 반환 순서에
    기대지 않고 매번 `timestamp` 문자열(ISO 8601이라 사전순 정렬이 곧 시간순) 기준으로
    명시적으로 정렬하도록 수정. `timestamp`는 1ms 해상도라 같은 밀리초에 연속 기록된 두 항목은
    정렬 기준만으로 구분되지 않는데(Array.sort는 안정 정렬이라 비교 함수가 0을 반환하면 원래
    순서 유지), 배열을 먼저 뒤집은 뒤 안정 정렬하면 그런 동시 항목도 "나중에 기록된 것이
    앞"이라는 올바른 최신순으로 남는다 — 이 순서를 바꾸지 않고 단순히 timestamp만으로
    정렬했을 때 실제로 기존 "newest first" 테스트가 간헐적으로 실패하는 회귀를 발견해(같은
    밀리초 충돌) 이 방식으로 고정
  - `apps/cnbiz-web/lib/audit/log.ts`의 `recordAuditEvent()`도 오래된 항목을 잘라내는(trim)
    로직이 동일하게 `store.list()` 반환 순서를 오래된순으로 가정하고 있어 같은 방식(timestamp
    기준 정렬)으로 수정 — Supabase에서 순서가 뒤바뀐 상태로 반환되면 실제로는 오래되지 않은
    항목이 잘려나갈 수 있었음
  - 테스트(신규 1개): `tests/audit/log.test.ts`에 `vi.useFakeTimers()`로 두 기록의 시각을
    완전히 고정해 같은 밀리초 충돌을 우연이 아니라 항상 재현하는 케이스 추가, 최신순 정렬이
    그 상황에서도 올바른지 검증

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run tests/audit/log.test.ts`(8개, 신규 1개 포함) — 같은 밀리초 충돌 재현 테스트를
  포함해 8회 연속 단독 실행 전부 통과, 수정 전에는 5회 중 3회 간헐적으로 실패함을 재현 후
  확인(우연한 타이밍이 아니라 실제 회귀였음을 검증)
- `npx vitest run`(전체, 3회 반복 실행) — 매번 770 tests 중 7~9건만 실패, 전부 기존에 이미
  문서화된 무관한 밀리초 타이밍 플레이크(`tests/ai/bridge.test.ts` 5건 + 다른 registry의
  "newest first"/`updatedAt` 비교)이고 `tests/audit/log.test.ts`는 3회 모두 실패 0건 확인
- 실제 원인이 된 사용자 리포트(Audit Log 상세 텍스트가 세로 한 글자씩 렌더링, SOLAPI 알림
  발송 기록을 필터로 못 찾음, 로그인 기록과 최신 알림 기록이 뒤섞여 보임)는 전부 이 3가지
  버그로 설명되며, 배포 후 화면에서 직접 재확인 필요(이 세션에서는 실제 프로덕션 데이터로
  재현했던 화면 캡처를 기준으로 코드 레벨 수정만 진행)

---

## 2026-08-26 (7)

### 수정 (Fixed)

- **Audit Log 동시 쓰기 경합으로 SOLAPI 알림 기록이 매번 사라지던 버그 수정**: SOLAPI 채널
  추가((6)번) 후 실제 배포 환경에서 문의 접수 테스트를 했을 때, 이메일·Slack 알림의 Audit Log
  기록은 정상 남는데 SOLAPI 기록만 매번 사라지는 것을 사용자가 직접 재현·보고. 원인 확인 결과
  `lib/inquiries/notify.ts`가 `Promise.all()`로 세 채널의 `recordAuditEvent()`를 동시에
  호출하는데, `recordAuditEvent()`는 "list()로 전체 읽기 → push → replaceAll()로 통째로 다시
  쓰기" 패턴이고, 프로덕션이 쓰는 `lib/db/supabaseStore.ts`의 `replaceAll()`은 "upsert(내
  스냅샷) → 내 스냅샷에 없는 행은 삭제"하는 방식이었다 — 이메일·Slack은 환경변수 미설정으로
  즉시 실패해 빠르게 쓰는데, SOLAPI는 실제 `fetch()` 네트워크 요청까지 가서 완료가 늦어지고,
  그 사이 이메일/Slack이 각자 오래된 스냅샷 기준으로 delete를 실행하면서 상대방이 이미 upsert한
  행(또는 나중에 SOLAPI가 쓴 행)을 지워버릴 수 있는 구조였다. `lib/db/fsStore.ts`(로컬
  전용)에는 이미 이 문제(Release Readiness Audit — Major #3)를 막는 collection 단위 Promise
  락이 구현돼 있었으나, 프로덕션이 실제로 쓰는 `supabaseStore.ts`에는 적용된 적이 없었다 — 이번
  SOLAPI 3채널 동시 호출이 처음으로 그 간극(fsStore만 보호되고 supabaseStore는 그대로 취약한
  상태)을 실사용에서 드러낸 것
  - `lib/db/collectionLock.ts`(신규) — `fsStore.ts`에 있던 락 구현(`createLockTable()`)을
    공용 모듈로 추출. list()/getDoc()는 읽은 뒤 자동 해제를 예약해두고, 곧바로 이어지는
    replaceAll()/setDoc()가 그 예약을 취소하고 잠금을 이어받아 쓰기까지 마친 뒤 해제하는 동일한
    메커니즘
  - `lib/db/supabaseStore.ts` — `list`/`replaceAll`/`getDoc`/`setDoc` 4개 메서드 전부
    `createLockTable()`의 락으로 감쌈. `getDefaultStore()`(`lib/db/index.ts`)가 store
    인스턴스를 프로세스당 1회만 생성해 캐시하므로, 한 요청 안에서 `Promise.all()`로 여러
    `recordAuditEvent()`가 동시에 호출돼도 전부 이 락 테이블을 공유해 직렬화된다(같은 프로세스
    내 동시 쓰기만 방지 — 서로 다른 서버리스 인스턴스 간 동시 쓰기까지는 막지 못하는 한계는
    fsStore.ts와 동일)
  - `lib/db/fsStore.ts` — 자체 락 구현을 제거하고 `collectionLock.ts`를 import해서 재사용하도록
    리팩터링(로직 중복 제거, 동작 변경 없음)
  - 테스트(신규 2개, `tests/db/supabaseStore.test.ts`): 실제 Supabase REST 응답 지연을 흉내 낸
    가짜 클라이언트(테이블 상태를 진짜로 보관·반영)로, (1) email/Slack처럼 빠르게 끝나는 호출과
    SOLAPI처럼 20ms 늦게 끝나는 호출 3개를 동시 실행해도 락 적용 후에는 0건도 유실되지 않음을
    확인, (2) 락 없이 raw upsert-then-delete-stale 시맨틱만으로 같은 시나리오를 재현해 실제로
    유실이 재현됨을 확인(수정 검증 테스트의 전제 자체가 깨지지 않았는지 회귀 감지용)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(769 tests, 신규 2개 포함 — 신규 실패 0건. 실패 10건은 기존에 이미
  문서화된 무관한 타이밍 플레이크(`tests/ai/bridge.test.ts`·여러 registry의 "newest first"
  밀리초 비교)로, `lib/db/`·`lib/inquiries/notify.ts`·`lib/inquiries/solapi.ts` 관련 테스트는
  전부 통과)
- `tests/db/fsStore.test.ts`(기존 7개, `collectionLock.ts` 추출 후에도 전부 통과 — 리팩터링이
  fsStore 동작에 회귀를 일으키지 않았음을 확인)
- 실제 프로덕션 환경(cnbiz.kr)에서 SOLAPI 자체 API가 실제로 호출된 적이 없다는 것도 사용자가
  SOLAPI 콘솔의 실제 메시지 로그(전송요청내역)로 직접 확인함 — 이는 이번 Audit Log 경합
  수정과는 별개 원인(SOLAPI 환경 변수가 재배포에 아직 반영되지 않았을 가능성)으로, 환경 변수
  재확인·재배포가 별도로 필요함을 사용자에게 안내

---

## 2026-08-26 (6)

### 추가 (Added)

- **의뢰 접수 관리자 알림 — SOLAPI(문자 SMS) 채널 추가(이메일·Slack과 병행, 3채널 체제)**:
  사용자가 이미 SOLAPI를 사용 중이라며 "솔라피 사용할수 있어"라고 요청. 앞서 검토했던
  플로우(Flow, flow.team)는 Open API가 유료 플랜 전용임이 확인되어 이번 범위에서 보류하고,
  대신 실제 사용 중인 SOLAPI를 세 번째 독립 채널로 추가 — 이메일(2026-08-26 (3))·
  Slack(2026-08-26 (5))과 동일하게 서로 완전히 독립적으로 동작하며 한 채널의 실패가 다른
  채널에 영향을 주지 않는다
  - **API 스펙 확인 경위**: 이 실행 환경에서 SOLAPI 공식 문서 도메인(`docs.solapi.com`,
    `developers.solapi.dev`)이 전부 네트워크 egress 차단(DNS 실패/차단 응답)으로 접근 불가.
    추측 대신 SOLAPI가 공식 배포하는 오픈소스 Node.js SDK(`github.com/solapi/solapi-nodejs`,
    npm `solapi` 패키지)를 GitHub에서 직접 clone해 실제 소스코드(`authenticator.ts`·
    `messageService.ts`·`defaultFetcher.ts`·`sendMessage.ts` 등)를 읽어 확인 — Base URL
    `https://api.solapi.com`, 발송 엔드포인트 `POST /messages/v4/send-many/detail`, 인증은
    `Authorization: HMAC-SHA256 apiKey=..., date=<ISO8601>, salt=<32자 영숫자>,
    signature=<hex>` 헤더(signature = `HMAC-SHA256(key=apiSecret, message=date+salt)`의 hex
    digest)임을 실제 1차 소스(공식 SDK)로 확정
  - `apps/cnbiz-web/lib/inquiries/solapi.ts`(신규) — `SolapiNotifier` 인터페이스 +
    `createSolapiNotifier(apiKey, apiSecret, to, from)`. `lib/inquiries/slack.ts`·
    `lib/contact/email/providers/resend.ts`와 동일하게 SDK 전체(effect 라이브러리 기반)를
    새 의존성으로 추가하지 않고 `fetch` 하나로 직접 호출하는 최소 구현으로 작성.
    Node 내장 `crypto`(`createHmac`·`randomBytes`)만 사용, 신규 npm 패키지 없음. 2xx 응답이어도
    배치 발송 전체가 실패로 집계된 경우(`failedMessageList.length > 0 && count.total ===
    count.registeredFailed`)는 오류로 처리 — 공식 SDK의 `MessageNotReceivedError` 판정 규칙과
    동일
  - `apps/cnbiz-web/lib/inquiries/notify.ts` — `notifyAdminOfNewInquirySolapi()` 신규 추가.
    이메일·Slack과 완전히 동일한 3갈래(환경 변수 미설정으로 건너뜀/발송 성공/발송 실패) 패턴으로
    Audit Log(`inquiry.notify_admin_solapi`, 이메일의 `inquiry.notify_admin`·Slack의
    `inquiry.notify_admin_slack`과 별도 액션)에 기록
  - `apps/cnbiz-web/app/api/inquiries/route.ts` — 이메일·Slack·SOLAPI 세 알림을
    `Promise.all()`로 동시 실행, 각 함수가 이미 자체 try/catch로 실패를 흡수하므로 한쪽이
    실패해도 나머지·Inquiry 접수 자체에는 영향 없음(기존 이메일+Slack과 동일한 격리 원칙 유지)
  - `apps/cnbiz-web/lib/audit/log.ts` — `AuditAction`에 `"inquiry.notify_admin_solapi"` 추가
  - `apps/cnbiz-web/app/developer/{audit-log,errors}/page.tsx` — 새 액션 라벨(`"의뢰 접수 알림
    SOLAPI"`)·톤 추가
  - `apps/cnbiz-web/.env.example` — `SOLAPI_API_KEY`·`SOLAPI_API_SECRET`·`SOLAPI_TO`·
    `SOLAPI_FROM` 4개 항목 문서화. `SOLAPI_FROM`은 SOLAPI 콘솔에 발신번호로 사전 등록·인증된
    번호여야 함을 명시(이 코드가 검증할 수 없는 SMS 게이트웨이 공통 요건 — 미등록 시 발송
    실패가 그대로 Audit Log에 남음)
  - 테스트(신규 8개): `tests/inquiries/solapi.test.ts`(4개) — 실제 `fetch` 호출을 가로채
    Authorization 헤더가 `HMAC-SHA256 apiKey=..., date=..., salt=<32자>,
    signature=<64자리 hex>` 형식으로 정확히 구성되는지, 요청 본문(`messages: [{to, from,
    text}]`) 형태가 맞는지, HTTP 오류·전체 실패(failedAll) 판정이 올바른지 검증.
    `tests/inquiries/notify.test.ts`에 Slack `describe` 블록과 동일한 패턴으로 SOLAPI
    발송 성공/환경 변수 일부 누락으로 건너뜀/notifier 예외/이메일·Slack·SOLAPI 3채널
    독립성 검증 4개 케이스 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(767 tests, 신규 8개 포함 — 신규 실패 0건. 실패 11건은 `tests/ai/bridge.test.ts`
  5건과 밀리초 타이밍에 좌우되는 기존 registry "newest first"/`updatedAt` 비교 플레이크
  6건으로, 전부 이전 세션들에서 이미 이번 변경과 무관함이 반복 확인된 것과 동일한 계열)
- **실제 SOLAPI 계정 자격증명이 이 환경에 없어(사용자의 실제 API Key/Secret을 받지 않음),
  실제 문자 발송 성공 경로는 End-to-End로 검증하지 못했다** — Slack 채널(2026-08-26 (5))
  때처럼 로컬 mock 서버로 실제 HTTP 요청까지 확인하는 대신, `createSolapiNotifier()`가
  실제로 구성하는 HTTP 요청(URL·메서드·Authorization 헤더의 정확한 서명 포맷·요청 본문)을
  `fetch`를 가로채 직접 검증하는 방식으로 대체했다 — 서명 알고리즘 자체는 SOLAPI 공식 SDK의
  실제 소스코드에서 그대로 가져온 것이므로, 이 코드가 SOLAPI 서버가 기대하는 것과 동일한
  형식의 요청을 만든다는 점은 높은 확신을 갖고 검증했으나, 실제 서버가 그 요청을 최종
  수락하는지(API Key/Secret 유효성, 발신번호 사전 등록 여부 등 계정별 사실)는 사용자가
  실제 값으로 배포 후 직접 확인 필요
  - Flow(플로우) 연동은 이번 범위에서 보류됨(사용자 확인: "api사용 할려면 유료로 사용
    해야해") — 코드 변경 없음

---

## 2026-08-26 (5)

### 추가 (Added)

- **의뢰 접수 관리자 알림 — Slack 채널 병행 추가**: 관리자 알림 이메일 미수신 문제를 계속
  겪던 중, 사용자가 "관리자 알림을 slack으로 하면 어때?"라고 제안. 이메일을 대체하는 대신
  병행하기로 확정("이메일 병행") — Slack Incoming Webhook은 Resend와 달리 발신 도메인 인증이
  필요 없어 설정이 더 간단하고, 두 채널 중 하나가 막혀도 다른 채널로는 알림이 가도록 함
  - `lib/inquiries/slack.ts`(신규) — `lib/contact/email/providers/resend.ts`와 동일한 fetch
    패턴으로 `SLACK_WEBHOOK_URL`에 JSON POST(`{text}`)하는 `SlackNotifier` 추상화
  - `lib/inquiries/notify.ts` — `notifyAdminOfNewInquirySlack()` 신규 추가.
    `notifyAdminOfNewInquiry()`(이메일)와 완전히 동일한 3갈래 패턴(환경 변수 미설정으로
    건너뜀/발송 성공/발송 실패)으로 Audit Log(`inquiry.notify_admin_slack`, 이메일의
    `inquiry.notify_admin`과 별도 액션)에 기록
  - `app/api/inquiries/route.ts` — 이메일·Slack 두 알림을 `Promise.all()`로 동시 실행. 각
    함수가 이미 자체 try/catch로 실패를 흡수하므로 한쪽이 실패해도 다른 쪽·Inquiry 접수
    자체에는 영향 없음(기존 이메일 단독 호출과 동일한 격리 원칙 유지)
  - `app/developer/{audit-log,errors}/page.tsx` — 새 액션 라벨(`"의뢰 접수 알림 Slack"`)·톤
    추가(기존 문서 생성 체인 추가 시와 동일한 갱신 패턴)
  - `.env.example` — `SLACK_WEBHOOK_URL` 항목 문서화(Slack Incoming Webhook 발급 안내 링크 포함)
  - 테스트(신규 4개, 기존 3개와 같은 파일): `tests/inquiries/notify.test.ts`에 Slack 발송
    성공/환경 변수 누락으로 건너뜀/webhook 예외/이메일·Slack 독립성 검증 4개 케이스 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(759 tests, 신규 4개 포함 — 신규 실패 0건. 실패 11건은 매 실행마다 항목이
  바뀌는 기존 밀리초 타이밍 플레이크와 `tests/ai/bridge.test.ts`로, 이번 변경과 무관함을
  실패 목록에서 재확인)
- **실제 로컬 mock Slack webhook 서버(포트 4176)로 End-to-End 실증**: dev 서버에
  `SLACK_WEBHOOK_URL`을 mock 서버 주소로 설정 → `POST /api/inquiries`로 실제 의뢰 생성 →
  mock 서버가 실제로 JSON payload(회사명·담당자·연락처·요구사항·Inquiry ID가 정확히 포함된
  Slack 메시지 텍스트)를 수신함을 확인 → `/api/audit?action=inquiry.notify_admin_slack`에
  `success:true` 기록 확인, 동시에 `CONTACT_EMAIL_TO/FROM`은 이 환경에 없어
  `inquiry.notify_admin`(이메일)은 예상대로 독립적으로 `success:false`(건너뜀)로 기록됨을
  확인 — 두 채널이 서로 영향을 주지 않고 독립적으로 동작함을 실제 요청으로 검증
- Playwright로 실제 로그인 세션에서 `/developer/errors`·`/developer/audit-log`에 새 라벨
  ("의뢰 접수 알림 Slack")과 실패 상세가 정상 렌더링됨을 확인
- 검증에 사용한 dev 서버·mock Slack 서버·developer 테스트 계정·Playwright/mock 임시 스크립트는
  검증 후 전부 종료·삭제

## 2026-08-26 (4)

### 수정 (Fixed)

- **`/developer` 사이드바가 일반적인 데스크탑 창 너비에서도 모바일처럼 세로로 쌓여 보이던 문제
  수정**: 사용자가 관리자 페이지 스크린샷을 보내며 "레이아웃이 이상해 정렬이 안 되어 있어"라고
  보고. 확인 결과 `app/developer/layout.tsx`·`components/developer/DeveloperNav.tsx`가 사이드바
  ↔ 본문 2단 레이아웃 전환 기준을 `lg:`(1024px)로 잡고 있어, 그보다 좁은(예: 창을 최대화하지
  않은 노트북, 분할 화면 등 640~1023px 범위— 실제로 흔한 실사용 창 너비) 화면에서는 27개 메뉴
  링크 전체가 본문 위에 세로로 길게 쌓인 뒤에야 대시보드 콘텐츠가 나오는 구조였음. CSS 자체가
  깨진 것은 아니고 반응형 분기점이 실사용 창 너비 대비 너무 높게 잡혀 있던 것
  - `app/developer/layout.tsx` — 사이드바+본문 컨테이너의 `lg:flex-row lg:items-start`를
    `md:flex-row md:items-start`(768px)로 하향
  - `components/developer/DeveloperNav.tsx` — 동일한 이유로 `lg:w-56 lg:border-b-0 lg:border-r
    lg:pb-0 lg:pr-4`를 `md:w-56 md:border-b-0 md:border-r md:pb-0 md:pr-4`로 하향(두 파일의
    분기점이 항상 일치해야 레이아웃이 어긋나지 않으므로 함께 변경)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(755 tests, 신규 실패 0건 — 실패 9건은 기존에 이미 문서화된 밀리초 타이밍
  플레이크와 `tests/ai/bridge.test.ts`로 이번 CSS 변경과 무관, 순수 클래스명 변경이라 로직
  테스트 영향 없음)
- Playwright로 실제 로그인 세션 기준 `/developer` 렌더링을 800/900/1023/1024/1440/390px
  6개 너비에서 확인 — 수정 전 800~1023px에서 사이드바(`nav[data-component-id=DeveloperNav]`)가
  풀폭으로 렌더링되던 것을, 수정 후 800px부터 이미 고정폭(224px) 2단 레이아웃으로 정상 전환됨을
  실측 확인(`boundingBox().width`). 1024px·1440px는 기존과 동일하게 2단 유지, 390px(모바일)는
  기존과 동일하게 세로 스택 유지되어 회귀 없음을 확인
- 검증에 사용한 dev 서버·developer 테스트 계정·Playwright 임시 스크립트는 검증 후 전부 종료·삭제

## 2026-08-26 (3)

### 수정 (Fixed)

- **의뢰 접수 시 관리자 알림 이메일이 안 온다는 실 배포 환경 반복 보고 — 원인을 직접 확인할 수
  있도록 실패 사유를 Audit Log/Error Report에 기록**: 사용자가 "관리자 알림 이메일 않옴" →
  "의뢰자 문의 접수 내용이 관리자 알림이 않옴"이라고 반복 보고. 코드를 확인한 결과
  `lib/inquiries/notify.ts`의 `notifyAdminOfNewInquiry()`가 `CONTACT_EMAIL_TO`/
  `CONTACT_EMAIL_FROM` 환경 변수 미설정·발송 실패 어느 경우든 `console.warn`/`console.error`만
  남기고 조용히 끝나는 구조였음을 확인 — 서버 로그 접근 권한이 없는 관리자는 "건너뛴 것인지,
  실제 발송에 실패한 것인지"조차 구분할 방법이 없었다(이번 세션의 다른 변경과는 무관한 기존
  코드, `git log` 확인 결과 최근 변경 이력 없음). 프로덕션 환경(Vercel/Resend) 자체는 이 세션
  환경에서 직접 접근할 수 없어(egress 차단) 실제 환경 변수 설정 여부까지는 확인하지 못했다 —
  이번 수정은 "원인이 무엇이든 관리자가 `/developer/errors`에서 직접 확인 가능하게" 만드는
  진단 가시성 개선이며, 근본 원인(환경 변수 누락인지 Resend 발신 도메인 미인증인지)은 사용자가
  Vercel/Resend 대시보드를 직접 확인해야 확정 가능
  - `lib/audit/log.ts` — `AuditAction`에 `"inquiry.notify_admin"` 추가(기존 27개 값 무변경)
  - `lib/inquiries/notify.ts` — 세 갈래(환경 변수 미설정으로 건너뜀 / 발송 성공 / 발송 실패)
    전부 `recordAuditEvent()`로 기록하도록 수정. `lib/websites/notify.ts`의
    `notifyCustomerOfDeployment(client, order, website, provider, store)`와 완전히 동일한
    패턴으로 `provider`·`store` 파라미터를 주입 가능하게 만들어(기존엔 함수 내부에서
    `getEmailProvider()`를 직접 호출) 유닛 테스트가 실제 이메일 발송 없이 검증 가능하도록 함.
    실패 사유는 어떤 환경 변수가 비어있는지(`CONTACT_EMAIL_TO`/`CONTACT_EMAIL_FROM`)까지
    구체적으로 detail에 남김
  - `app/developer/{audit-log,errors}/page.tsx` — 새 액션 라벨(`"의뢰 접수 알림 이메일"`)·톤
    추가(기존 문서 생성 체인 추가 시와 동일한 갱신 패턴)
  - 테스트(신규 3개): `tests/inquiries/notify.test.ts` — 발송 성공/환경 변수 누락으로 건너뜀/
    Provider 예외 세 경로 모두 Audit Log에 정확한 success 여부·detail이 기록되는지 검증
    (`tests/websites/notify.test.ts`와 동일한 fs 임시 디렉터리 격리 패턴)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(755 tests, 신규 3개 포함 — 신규 실패 0건. 실패 9건은 매 실행마다 항목이
  바뀌는 기존 밀리초 타이밍 플레이크(`tests/{requests,websites,inquiries,design/
  review-registry}/registry*.test.ts`)와 `tests/ai/bridge.test.ts`로, 전부 이 세션의 이전
  변경들에서 이미 `git stash`로 무관함을 확인한 것과 동일한 계열)
- 이 실행 환경에는 실제 Resend API 키·프로덕션 Vercel 환경 변수가 없어(egress 차단으로
  cnbiz.kr/Vercel 대시보드 접근 불가), 실제 프로덕션에서 이 진단 정보가 정확한 원인을 가리키는지
  실제 이메일 발송으로는 검증하지 못했다 — 로직 자체(세 갈래 분기와 Audit Log 기록)는 유닛
  테스트로 전부 확인

## 2026-08-26 (2)

### 추가 (Added)

- **정보 요청서(Launch Request) — 사이트 유형 기반 항목 자동 추천**: 사용자가 "사이트 개발마다
  정보 요청서 내용이 다르잖아?"라고 확인 질문 후 "siteType에 따라 기본 항목 자동 추천되게
  해줘"라고 요청. 앞선 세션에서 AskUserQuestion으로 "관리자가 직접 체크박스로 선택"을 택했던
  것과 배치되지 않도록 — 자동 추천은 체크박스를 미리 채워주는 시작점일 뿐, 관리자가 그 자리에서
  자유롭게 추가·해제한 뒤 생성하는 기존 흐름은 그대로 유지
  - `lib/launchRequests/catalog.ts` — `getRecommendedServiceIds(siteType)` 신규 추가.
    `RECOMMENDED_SERVICES_BY_SITE_TYPE` 매핑은 지어내지 않는다는 원칙에 따라 최소한만 구성 —
    모든 유형 공통으로 `domain`(예외 없이 필요), `shopping`에 `payment`(온라인 결제가 핵심
    기능), `education`에 `payment`·`mediaStreaming`(강의 결제·영상 재생이 핵심 기능) 추가.
    나머지 유형(landing/portfolio/corporate/agency/dental/hospital/restaurant/blog/website)은
    결제·스트리밍이 필수라고 단정할 근거가 없어 `domain`만 추천 — siteType이 비어있거나
    알 수 없는 값(관리자가 직접 등록한 의뢰 등, `/developer/inquiries/new`에는 siteType 입력
    필드 자체가 없음을 확인)이어도 `domain`으로 안전하게 폴백
  - `app/developer/inquiries/[id]/page.tsx` — 의뢰 로드 시 `inquiry.siteType`으로
    `selectedServiceIds`를 미리 채움. "정보 요청서" 카드에 어떤 유형 기준으로 추천됐는지
    안내 문구 표시 + "추천 항목으로 초기화" 버튼(관리자가 이것저것 눌러보다 처음 추천값으로
    되돌리고 싶을 때) 추가. 카탈로그 항목 자체나 생성 API(`POST /api/launch-requests`)는
    무변경 — 여전히 관리자가 실제로 체크한 항목만 저장됨
  - 테스트(신규 6개): `tests/launchRequests/catalog.test.ts` —
    `getLaunchRequestCatalogItem()` 기존 동작 확인 + `getRecommendedServiceIds()`의 유형별
    매핑·빈 값 폴백·카탈로그 존재 항목만 참조하는지(stale id 방지) 검증

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(752 tests, 신규 6개 포함 — 신규 실패 0건. 실패 8건은 매 실행마다 항목이
  바뀌는 기존 밀리초 타이밍 플레이크(`tests/{requests,websites,inquiries,design/
  review-registry}/registry*.test.ts`)와 `tests/ai/bridge.test.ts`로, 이전 세션에서 이미
  이번 기능과 무관함을 `git stash`로 확인한 것과 동일한 계열)
- Playwright로 dev 서버 기준 실제 확인: siteType="shopping"으로 의뢰 생성 → 의뢰 상세 화면
  진입 시 도메인·결제 서비스 연동이 자동으로 체크되어 있고 소셜 로그인은 체크되지 않음을 확인,
  안내 문구에 "쇼핑몰" 유형이 정확히 표시됨을 확인 → siteType="portfolio"로 별도 의뢰 생성 →
  도메인만 체크됨을 확인(결제는 미체크) → 결제를 수동으로 체크 → "추천 항목으로 초기화" 클릭 →
  다시 도메인만 체크된 상태로 정확히 복원됨을 확인
- 검증에 사용한 dev 서버·developer 테스트 계정·Playwright 임시 스크립트는 검증 후 전부 종료·삭제

## 2026-08-26

### 추가 (Added)

- **`/contact` 이후 단계 — "정보 요청서"(Launch Request) 신규 추가**: 사용자가 다른 서비스
  (EnglishPro)의 "서비스 런칭 정보 요청서" 스크린샷을 예시로 보여주며, 개발 착수 후 의뢰자에게
  도메인·결제·소셜로그인 등 계정 생성과 API 키 발급을 요청하는 문서가 지금 시스템에는 없다는
  점을 확인. 새로 만들기 전 두 가지가 프로젝트마다 달라질 수 있는 부분이라 AskUserQuestion으로
  확인 — ① 항목 결정 방식은 "관리자가 직접 체크박스로 선택"(추천, siteType 기반 자동 추천은
  실제와 다를 위험이 있어 배제), ② 의뢰자가 입력하는 API 키 등 민감정보는 "서버 저장 안 함 —
  입력→복사/이메일 텍스트 생성까지만"(추천, 평문 시크릿을 시스템 DB에 남기지 않음)으로 확정
  - `lib/launchRequests/catalog.ts`(신규) — 도메인·결제 서비스 연동(토스페이먼츠)·소셜
    로그인(카카오/네이버)·이메일 발송(Resend)·웹 분석(Google Analytics)·동영상 스트리밍 6종의
    고정 카탈로그. 각 항목은 이 저장소가 실제로 이미 연동한 서비스(Resend·GA4)이거나 국내
    시장에서 널리 쓰이는 범용 서비스(토스페이먼츠·카카오/네이버·도메인 등록)만 채택 — CNBIZ
    고유 정책이나 프로젝트별 실제 사실을 지어내지 않음(지어낼 수 없는 부분은 관리자가 체크박스로
    직접 골라 확정)
  - `lib/launchRequests/{types,registry}.ts`(신규) — `lib/proposals`와 완전히 동일한
    `CollectionStore` 기반 registry 패턴. `estimate.generate` 등 기존 문서 생성 체인과 달리 AI를
    호출하지 않는 순수 메타데이터 레코드(선택된 서비스 id + 필수/선택 여부만 저장, 실제 API 키
    값은 레코드에 포함되지 않음)
  - `POST /api/launch-requests`(생성, developer 로그인 필요)·`GET /api/launch-requests`(목록)·
    `GET /api/launch-requests/[id]`(admin 단건 조회) — `lib/audit/log.ts`에
    `"launchRequest.generate"` 액션 추가, `lib/metrics/registry.ts`에
    `launchRequestGenerationCount` 카운터 추가(기존 estimate/specification/.../proposal 카운터와
    완전히 동일한 패턴)
  - `GET /api/launch-requests/public/[id]`(신규, 비로그인 공개 조회 전용) — 의뢰자가 로그인 없이
    여는 링크가 사용한다. `lib/auth/rbac.ts`의 `UNGATED_API_PREFIXES`에
    `"/api/launch-requests/public"` 추가 — 이 prefix에는 GET 핸들러만 존재해(POST 없음) 생성
    라우트(`POST /api/launch-requests`, developer 게이팅 유지)에는 영향이 없음을 확인. 응답에는
    companyName·선택된 서비스 id/필수여부만 담고, 카탈로그의 안내 문구는 클라이언트가
    `catalog.ts`를 직접 import해 렌더링(민감정보 아니므로 중복 전송하지 않음)
  - `app/developer/inquiries/[id]/page.tsx` — "정보 요청서" 카드 신규 추가. 카탈로그 6개 항목을
    체크박스로 표시(필수/선택 배지는 카탈로그 기본값), 선택 후 "정보 요청서 생성" 버튼으로
    `LaunchRequestRecord` 생성, 생성된 레코드는 `/developer/launch-requests/[id]`로 링크
  - `app/developer/launch-requests/{page,[id]/page}.tsx`(신규) — 목록(기존 `/developer/proposals`
    목록과 동일한 패턴)·상세(선택된 항목 목록 + 의뢰자에게 보낼 공개 링크를 클립보드로 복사하는
    버튼). `DeveloperNav`의 "기획" 그룹에 "정보 요청서" 링크 추가
  - `app/launch-request/[id]/page.tsx`(신규, 공개 페이지, 로그인 불필요) — `@cnbiz/ui`·
    `@cnbiz/layout-primitives`(공개 마케팅 페이지와 동일한 컴포넌트)로 EnglishPro 예시와 유사한
    레이아웃 구성: 필수/선택 항목 수 요약 → 서비스별 카드(설명·비용·입력 필드·가입 및 설정
    방법·주의사항) → "입력 내용 복사"(`navigator.clipboard`)·"이메일로 전송"(`mailto:` 링크,
    백엔드를 거치지 않음) 버튼. 입력한 API 키 값은 이 컴포넌트의 React state에만 존재하고 어떤
    API에도 전송되지 않음(AskUserQuestion에서 확정한 "서버 저장 안 함" 원칙을 코드 구조로 보장)
  - `app/developer/{audit-log,errors}/page.tsx`·`app/developer/metrics/page.tsx`·
    `components/developer/dashboard/MetricsWidget.tsx` — 새 액션 라벨/톤, 새 카운터 표시 추가
    (기존 문서 생성 체인과 완전히 동일한 갱신 패턴)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과 — 신규 라우트
  6개(`/api/launch-requests`·`/api/launch-requests/[id]`·`/api/launch-requests/public/[id]`·
  `/developer/launch-requests`·`/developer/launch-requests/[id]`·`/launch-request/[id]`) 정상 생성
- `npx vitest run`(746 tests, 신규 rbac/metrics 테스트 포함 — 신규 실패 0건. 실패 6~8건은 매 실행
  마다 항목이 바뀌는 기존 밀리초 타이밍 플레이크(`tests/{requests,websites,inquiries,design/
  review-registry}/registry*.test.ts`의 "newest first" 정렬 비교)와 `tests/ai/bridge.test.ts`
  5건(전부 이번 변경분을 `git stash`로 제거한 상태에서 동일하게 재현됨을 확인해 무관함을 검증)
- Playwright로 dev 서버 기준 전체 플로우 실제 실행: `POST /api/inquiries`로 의뢰 생성 →
  developer 계정으로 로그인 → 의뢰 상세에서 "도메인"·"결제 서비스 연동" 체크 → 정보 요청서 생성
  → 관리자 상세 화면에 두 항목 정상 표시 확인 → 쿠키를 모두 지운(비로그인) 상태로 공개 링크
  (`/launch-request/{id}`) 접속 → 필수 항목 2개 배지·두 서비스 카드·입력 필드·설정 안내·주의사항
  정상 렌더링 확인 → 도메인 필드에 실제 값 입력 → 클립보드 권한을 부여한 상태에서 "입력 내용
  복사" 클릭 → 클립보드에 입력한 값과 회사명이 포함된 텍스트가 정확히 담김을 확인(백엔드로 전송
  없이 로컬에서만 조립됨을 실증) → 데스크탑(1440px)·모바일(390px) 스크린샷으로 레이아웃 확인,
  콘솔 에러는 기존에 이미 문서화된 파비콘 404 1건 외 없음 확인
- RBAC 변경 검증: `resolveProtectedArea("/api/launch-requests/public/abc123")`가 `null`(비로그인
  허용)이면서 `resolveProtectedArea("/api/launch-requests", "POST")`·`GET /api/launch-requests/
  [id]`는 여전히 `"developer"`로 게이팅됨을 유닛 테스트로 확인, `POST /api/launch-requests`를
  익명으로 호출하는 경로가 새로 열리지 않았음을 재확인
- 검증에 사용한 dev 서버·developer 테스트 계정(`qa-verify@example.com`)·Playwright 임시
  스크립트는 검증 후 전부 종료·삭제. 테스트 중 생성된 Inquiry/Client/WebsiteOrder/AiJob/
  LaunchRequest 레코드는 로컬 fs 폴백 데이터(`lib/data/*.json`, git 미추적)에만 남아있고
  저장소에는 포함되지 않음

## 2026-08-25 (15)

### 추가 (Added)

- **`/contact` "기능 체크리스트"를 ERP까지 확대**: 쇼핑몰·홈페이지에만 있던 기능 체크리스트가
  ERP에는 없어 궁금해하신 사용자에게 이유(CNBIZ의 실제 ERP 작업 방식을 모른 채 항목을 지어낼
  수 없었음)를 설명. 사용자가 직접 재고관리·회계연동·전자결재 3개 항목을 확인해줘, 이 3개
  + 업계에서 널리 쓰이는 일반적인 ERP 모듈 명칭(인사/급여·구매/발주·생산·거래처·매출/영업·
  조직/권한관리, CNBIZ 고유 방식이 아닌 범용 용어)을 더해 쇼핑몰·홈페이지와 동일하게 10개
  항목으로 구성(사용자 확인 후 진행)
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — `FEATURE_CHECKLISTS`에 `erp` 키
    추가. 체크리스트 단계 표시 조건을 `serviceCategory === "shopping" || "website"`
    하드코딩에서 `FEATURE_CHECKLISTS[serviceCategory]` 존재 여부로 일반화 — 앞으로 체크리스트
    항목이 확정되는 카테고리가 늘어나도 조건문을 다시 손댈 필요 없이 이 레코드에만 추가하면
    됨. 자동화프로그램·기타는 여전히 체크리스트 없이 자유 텍스트로만 받음(무변경)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(737/744 통과 — 실패 7건은 기존에 이미 문서화된 `tests/{requests,websites,
  inquiries}/registry.test.ts`의 밀리초 타이밍 플레이크, 이번 변경과 무관)
- Playwright로 ERP 선택 시 9→11단계로 체크리스트 단계가 정확히 나타나고 10개 항목(재고관리·
  회계연동·전자결재·인사/급여관리·구매/발주관리·생산관리·거래처관리·매출/영업관리·조직/
  권한관리·관리자 페이지)이 정상 렌더링됨을 실제 조작으로 확인. 검증에 사용한 dev 서버·
  Playwright 임시 스크립트는 검증 후 전부 종료·삭제

## 2026-08-25 (14)

### 추가 (Added)

- **`/contact`에 "무엇을 만들고 싶으신가요?"(제작 항목) + 쇼핑몰/홈페이지 전용 기능
  체크리스트 단계 추가**: "AI 대화 상담" 아이디어는 프로덕션 AI 키·비용·지연·남용 방지가
  새로 필요해 범위가 크다고 안내한 뒤, 대안으로 "AI가 체크리스트를 작성해주고 의뢰자는
  체크만 하면 어떨까"라는 제안을 받음. AI 호출 없이도 안전하게 구현 가능한 정적
  체크리스트(웹 개발 상식 수준)로 우선 시작하고, 어떤 유형에 보여줄지는 별도 질문(사용자
  확인: "새 질문으로 추가" — 기존 "프로젝트 유형" 11개 목록은 다른 화면(웹사이트 생성기)에서도
  쓰여 손대지 않음) + "쇼핑몰·홈페이지 먼저"(ERP·자동화프로그램은 CNBIZ의 실제 작업 방식을
  모르는 상태에서 항목을 지어내지 않기 위해 이번 범위에서 제외)로 확정
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — `STEPS`(고정 배열)를
    `buildSteps(serviceCategory)`(현재 선택에 따라 달라지는 함수)로 전환. "연락처"와
    "프로젝트 유형" 사이에 신규 "제작 항목" 단계(쇼핑몰/홈페이지/ERP/자동화프로그램/기타
    칩 선택, `serviceCategory` 필드, survey에 "희망 제작물"로 담김) 추가. 선택값이
    "shopping"/"website"일 때만 그 바로 뒤에 "기능 체크리스트" 단계(다중 선택 칩 —
    쇼핑몰: 상품 카테고리·장바구니·결제·배송조회·반품교환·회원가입·리뷰·쿠폰·재고관리·
    관리자페이지 / 홈페이지: 회사소개·서비스소개·포트폴리오·오시는길·문의폼·채용정보·
    다국어·공지사항·SNS연동·관리자페이지, `survey`에 "희망 기능"으로 담김)를 조건부로
    끼워 넣음 — 이 두 단계 모두 없어도(ERP·자동화프로그램·기타 선택 시) 나머지 흐름은
    그대로 이어짐
  - 단계 수가 선택에 따라 동적으로 변하므로(9~11단계) `currentStep`은 항상 그 시점의
    `steps` 배열에 대한 단순 인덱스로만 취급 — "제작 항목" 단계 자체보다 앞쪽 단계 구조는
    선택과 무관하게 고정이라 별도 보정 로직 없이도 안전함을 실제 왕복 시나리오(선택→진행→
    되돌아가서 다른 항목으로 변경→다시 진행)로 확인
  - 필드·검증·업로드·제출 로직은 무변경 — `survey`에 담기는 값만 늘었을 뿐 기존 필수
    필드(담당자명·이메일·문의 내용) 검증과 에러 단계 자동 이동 로직을 그대로 재사용

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(734/744 통과 — 실패 10건은 기존에 이미 문서화된 `tests/{requests,
  websites,inquiries}/registry.test.ts`의 밀리초 타이밍 플레이크, 이번 변경과 무관, 회귀 없음)
- Playwright로 프로덕션 동작(`next dev`) 실제 조작 확인 — 쇼핑몰 선택 시 10→11단계로
  체크리스트 단계가 정확한 위치에 나타남, ERP 선택 시 체크리스트 단계 자체가 없이 바로
  "예산" 단계로 넘어감, "이전"으로 되돌아가 쇼핑몰↔자동화프로그램을 여러 차례 바꿔도
  크래시나 잘못된 단계 이동 없이 정확히 반영됨을 확인. 최종 제출 네트워크 요청을 가로채
  `survey["희망 제작물"]`·`survey["희망 기능"]`(선택한 체크리스트 항목의 한글 라벨,
  쉼표로 결합)이 정확한 값으로 전달됨을 확인
- 검증에 사용한 dev 서버·Playwright 임시 스크립트는 검증 후 전부 종료·삭제

## 2026-08-25 (13)

### 추가 (Added)

- **`/contact` 문의 폼에 "회사 정보"·"참고 자료" 단계 추가 — AI 분석 완성도 개선**:
  사용자가 "cnbiz.kr 자체 /contact 의뢰를 하면 더 자세한 정보가 필요하지 않아"라고 질문.
  실제로 확인한 결과, AI 분석의 완성도 체크리스트(`lib/ai-analysis/score.ts`, 10개 항목)
  중 기존 7단계 폼은 4개(회사명·담당자명·연락처·서비스 설명)만 채울 수 있고 나머지 6개
  (업종·로고·서비스 사진·참고 사이트·브랜드 컬러·도메인)는 폼에 해당 필드 자체가 없어
  자유 텍스트로 아무리 자세히 적어도 완성도가 40/100을 넘을 수 없는 구조였음을 확인.
  전부(6개)를 각각 단계로 늘리면 이탈률이 오를 수 있어, "회사 정보"(업종·브랜드컬러·
  도메인, 짧은 텍스트 3개를 한 화면에)와 "참고 자료"(로고·사진 파일 업로드 + 참고 사이트
  URL, 한 화면에)로 묶어 2단계만 추가하는 방향으로 사용자와 합의 후 진행(관리자용
  `/developer/inquiries/new`가 이미 지원하던 첨부 업로드 흐름을 공개 폼에도 연결한다는
  것은 해당 라우트 주석에 원래 의도로 이미 명시되어 있던 내용)
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — 7단계 → 9단계로 확장.
    "회사 정보"(선택, `industry` 필드 + `survey`에 담기는 `브랜드컬러`/`도메인`), "참고
    자료"(선택, 참고 사이트 URL 쉼표 입력 → `referenceUrls`, 드래그&드롭 지원 다중 파일
    업로드 → 제출 시 `/api/inquiries/upload`로 하나씩 업로드 후 `uploadedFiles`) 신규.
    `StepConfig.key`를 `keyof FormState`에서 `string`으로 완화하고 `requiredField`를
    별도로 분리해, 여러 필드를 한 단계에 묶는 그룹 단계도 기존 필수 필드 검증·에러
    단계 이동 로직을 그대로 재사용하도록 함(로직 중복 없음)
  - `apps/cnbiz-web/app/api/inquiries/upload/route.ts` — 관리자 전용이던 첨부 업로드
    API를 공개 문의 폼과 공유하도록 확장. `POST /api/inquiries`와 동일한 IP 기준
    rate limit(`lib/inquiries/spam.ts` 재사용) 추가 — 로그인 없는 익명 호출자도 받게
    되므로 남용 방지
  - `apps/cnbiz-web/lib/auth/rbac.ts` — `UNGATED_EXACT_ROUTES`에 `POST
    /api/inquiries/upload` 추가(기존 `POST /api/inquiries`와 동일한 패턴). GET 등 다른
    메서드·`/api/inquiries/upload/[id]` 같은 다른 경로는 그대로 developer 게이팅 유지
  - `apps/cnbiz-web/tests/auth/rbac.test.ts` — 위 게이팅 변경을 검증하는 테스트 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- `npx vitest run`(신규 rbac 테스트 포함 735/744 통과 — 실패 9건은 전부
  `tests/{requests,websites,inquiries}/registry.test.ts`의 "newest first" 정렬 테스트가
  같은 밀리초에 생성된 두 레코드의 `createdAt`/`updatedAt`을 비교하다 발생하는 기존
  타이밍 플레이크로, `git stash`로 이번 변경을 제거한 상태에서도 동일하게 재현됨을 확인해
  무관함을 검증)
- Playwright로 `next dev`(fs 폴백) 기준 신규 2단계 실제 조작 확인 — "회사 정보" 단계에서
  업종·브랜드컬러·도메인 입력, "참고 자료" 단계에서 참고 사이트 URL 입력 + 실제 이미지
  파일을 드래그&드롭 input으로 업로드(스테이징 목록에 파일명·용량 표시, 삭제 버튼 동작)
  확인. 최종 제출 시 네트워크 요청을 가로채 실제 `POST /api/inquiries` payload를 검사 —
  `industry`·`survey.{브랜드컬러,도메인}`·`uploadedFiles`(실제 업로드된 URL)·
  `referenceUrls`(배열로 정상 분리)가 모두 정확한 형태로 전달됨을 확인, 이어서 "문의가
  접수되었습니다" 성공 화면까지 정상 도달 확인
- 신규 게이팅 테스트(`POST /api/inquiries/upload`는 비로그인 허용, 다른 메서드/경로는
  developer 게이팅 유지) `npx vitest run tests/auth/rbac.test.ts` 37/37 통과
- 검증에 사용한 dev 서버·Playwright 임시 스크립트·테스트 이미지 파일은 검증 후 전부 종료·삭제

## 2026-08-25 (12)

### 변경 (Changed)

- **`/contact` 문의 폼을 cnbiz.ai.kr/quote 스타일의 단계별 인터뷰형 레이아웃으로 전환**:
  사용자가 cnbiz.ai.kr/quote(진행 단계 표시·질문 하나씩·이전/다음 버튼이 있는 견적
  설문 마법사) 스크린샷을 보내며 "문의 인터뷰지 레이아웃이 이렇게 되어 있어"라고 요청.
  다만 그 페이지의 13개 질문(도메인·호스팅·로고 파일 업로드 등)은 "AI로 홈페이지를 빠르게
  만들어주는" cnbiz.ai.kr 제품 전용 질문이라, 컨설팅·AI/ML·개발·클라우드까지 아우르는
  cnbiz.kr /contact의 문의 성격과 다름을 짚고 방향을 확인 — 사용자가 "레이아웃(진행
  단계·질문 하나씩·이전/다음)만 가져오고, 기존 문의 필드(담당자명·회사명·이메일·연락처·
  희망 사이트 유형·예산·문의 내용)를 단계별로 재구성"하는 방향(추천안)을 선택
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — 단일 스크롤 폼을 7단계
    (담당자명 → 회사명 → 이메일 → 연락처 → 프로젝트 유형 → 예산 → 문의 내용)로 재구성.
    상단에 진행률 바(`N / 7` + 단계 라벨), 각 단계 카드(`@cnbiz/ui`의 `Card` 재사용)에
    질문 헤딩·입력 필드·단계별 Tip 문구, 하단에 이전/다음(마지막 단계는 "문의 보내기")
    버튼 배치. "희망 사이트 유형" 단계는 기존 `<Select>` 드롭다운을 `WEBSITE_TYPES`
    기반 칩(토글 버튼) 선택 UI로 전환(단일 선택, 다시 클릭 시 선택 해제)
  - **필드·검증·제출 로직은 전혀 변경하지 않음** — `parseInquiryInput`/
    `validateInquiryInput`(`lib/inquiries/validate.ts`)과 `POST /api/inquiries` 호출을
    그대로 재사용. 필수 필드(담당자명·이메일·문의 내용)는 해당 단계에서 값이 비어 있으면
    "다음" 버튼이 비활성화되고, 최종 제출 시 서버와 동일한 검증에서 오류가 나면(예:
    이메일 형식 오류) 오류가 발생한 필드의 단계로 자동 이동해 오류 메시지를 보여줌
  - 접수 완료 화면(성공 메시지)은 기존과 동일하게 유지, "새 문의 작성하기" 클릭 시
    1단계로 초기화되도록 보강

### 수정 (Fixed)

- **`<form>`에 기존에 있던 `noValidate` 속성이 재작성 과정에서 누락되어 있던 것을 실제
  테스트 중 발견·수정**: 이메일 단계에서 유효하지 않은 값을 입력해도 "다음" 버튼이
  브라우저 자체의 `type="email"` 기본 검증에 걸려 클릭이 아예 씹히는(자체 JS 로직에
  도달하지 못하는) 현상을 Playwright로 재현. 원래 단일 폼도 `noValidate`로 브라우저
  기본 검증을 끄고 `lib/inquiries/validate.ts`만 신뢰하던 것을 재작성 시 빠뜨린 것으로
  확인, `<form onSubmit={handleFormSubmit} noValidate>`로 복원

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- Playwright로 프로덕션 빌드 기준 전 단계 실제 조작 확인 — 1단계(필수, 빈 값일 때 "다음"
  비활성화 → 입력 후 활성화) → 2단계(선택 항목, 비워도 진행) → 3단계(이메일 필수) →
  4단계(선택) → 5단계(프로젝트 유형 칩 선택, 클릭 시 강조 표시) → 6단계(선택) → 7단계
  (문의 내용 필수, 빈 값일 때 "문의 보내기" 비활성화) → "이전" 버튼으로 되돌아가기 정상
  동작 확인. 일부러 잘못된 이메일 형식으로 마지막 단계까지 진행 후 제출 → 서버 검증
  오류로 3단계(이메일)로 자동 복귀하고 오류 메시지가 정확히 표시됨을 확인(이메일 단계가
  아닌 다른 단계에서 발생한 검증 오류도 해당 단계로 정확히 이동하는 로직 확인)
- 프로덕션 빌드(`next start`)로는 이 환경에 `SUPABASE_URL` 등이 설정되어 있지 않아
  `/api/inquiries`가 항상 500(`getDefaultStore()`의 기존 production-misconfig 안전장치,
  이번 변경과 무관)을 반환해 실제 접수 성공까지는 검증하지 못함 — 동일 코드를 `next dev`
  (미설정 시 로컬 fs 폴백, 기존 동작)로 재기동해 처음부터 끝까지 실제 접수 성공 → "문의가
  접수되었습니다" 성공 화면 전환까지 확인
- 데스크탑(1440px)·모바일(390px) 스크린샷으로 진행률 바·질문 카드·칩 선택·Tip 박스 레이아웃
  정상 렌더링 확인
- 검증에 사용한 dev/prod 서버·Playwright 임시 스크립트는 검증 후 전부 종료·삭제

## 2026-08-25 (11)

### 변경 (Changed)

- **하단 CTA 배너("프로젝트 문의하기") 버튼을 cnbiz.ai.kr의 견적 문의 페이지로 연결**:
  사용자가 스크린샷에 빨간펜으로 홈페이지 하단 "프로젝트를 상담해보세요" 배너의 주 버튼을
  표시하고 "체크된 부분 https://cnbiz.ai.kr/quote 링크 연결해줘"라고 요청. 이 버튼은
  Home·About·Services·Portfolio 4개 페이지가 공유하는 `CTASection` 컴포넌트 하나이므로,
  한 번의 수정으로 4개 페이지 전부에 동일하게 반영됨
  - `apps/cnbiz-web/lib/links.ts` — 기존 `CNBIZ_AI_URL`과 동일한 패턴으로
    `CNBIZ_QUOTE_URL`(`NEXT_PUBLIC_CNBIZ_QUOTE_URL` env override, 기본값
    `https://cnbiz.ai.kr/quote`) 신규 추가
  - `apps/cnbiz-web/components/sections/CTASection.tsx` — 주 버튼("프로젝트 문의하기")의
    `href`를 `/contact`에서 `CNBIZ_QUOTE_URL`로 교체. Header·Footer·MobileMenu의
    "문의하기"/"프로젝트 문의하기" 링크와 CTASection 하단의 보조 텍스트 링크("AI 홈페이지
    무료 제작 서비스")는 이번 요청 범위(체크 표시된 버튼 하나)에 해당하지 않아 그대로 `/contact`·
    `CNBIZ_AI_URL` 유지
  - `apps/cnbiz-web/.env.example` — 기존 `NEXT_PUBLIC_CNBIZ_AI_URL` 문서화와 동일한 형식으로
    `NEXT_PUBLIC_CNBIZ_QUOTE_URL` 항목 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 렌더링된 HTML을 직접 확인 — `/`·`/about`·`/services`·
  `/portfolio` 4개 페이지 전부 CTA 버튼이 `https://cnbiz.ai.kr/quote`로 연결됨을 확인,
  Header·Footer의 "문의하기"/"프로젝트 문의하기"는 여전히 `/contact`로 남아 있어 이번
  변경이 요청된 범위(하단 CTA 버튼 하나)로만 정확히 한정됨을 확인
- 검증에 사용한 프로덕션 서버는 검증 후 종료(저장소에 포함되지 않음)

## 2026-08-25 (10)

### 추가 (Added)

- **메인 히어로 배경에 랩탑 목업 이미지를 아주 옅게 텍스처로 추가**: 사용자가 방금 화면
  쇼케이스에서 제외한 랩탑("Concert") 목업 이미지를 다시 업로드하며 "이 이미지를 메인
  배너 이미지로 하면 어때?"라고 질문. 이미지를 전면에 크게 내세우면 실제 서비스 정보를
  담은 "Core Services" 패널(빈 배너 지적을 해결하려 넣은 실콘텐츠)을 밀어내거나 가릴
  위험이 있다고 판단해, 전면 배치 대신 "배경에 아주 옅게 깔아 서비스 패널과 함께 쓰는"
  절충안을 제안했고 사용자가 "만들어줘"로 승인
  - `sharp`로 원본을 1400×885px·89KB로 리사이즈·압축(품질 80, mozjpeg) 후
    `apps/cnbiz-web/public/images/hero-showcase.jpg`에 저장
  - `apps/cnbiz-web/components/sections/HeroSection.tsx` — 기존 장식용
    `pointer-events-none absolute inset-0` 레이어 안에 `next/image`로 이미지를 추가,
    `opacity-[0.14]`로 아주 옅게 처리하고 `radial-gradient` 기반 CSS `mask-image`로
    가장자리를 부드럽게 페이드아웃시켜 다크 배경(`slate-900`)과 각진 경계 없이 자연스럽게
    섞이도록 함(복잡한 콤마 포함 그라디언트라 Tailwind 임의 클래스 대신 인라인
    `style={{ maskImage, WebkitMaskImage }}`로 직접 지정 — 이번 세션 초반에 발견된
    Tailwind 패키지 스캔 누락 버그를 겪은 뒤 위험을 줄이기 위한 선택). 기존 다른 장식
    요소와 동일하게 `lg:block`으로 데스크탑에서만 노출, 텍스트·Core Services 패널·CTA
    버튼은 전혀 변경하지 않음

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 Playwright로 데스크탑(1440px) 스크린샷 확인 — 이미지가
  우측 상단에 은은한 텍스처로만 보이고 텍스트·Core Services 패널 가독성에 영향 없음을
  확인, 모바일(390px)에서는 `lg:block`으로 정상 숨겨져 레이아웃 영향이 없음을 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (9)

### 변경 (Changed)

- **화면 쇼케이스 섹션 — 랩탑(미디어) 이미지 삭제, 나머지 7장을 좌우 스크롤 필름스트립으로 전환**:
  사용자가 스크린샷에 빨간펜으로 랩탑 이미지를 동그라미 표시하고 "체크된 부분 삭제하고
  나머지는 좌우 스크롤 기능으로 만들어줘"라고 요청
  - `apps/cnbiz-web/components/sections/ShowcaseSection.tsx` — 두 개로 나뉘어 있던 그리드
    (상단 3장 콜라주 + 하단 5장 그리드)를 하나의 가로 스크롤 컨테이너로 통합, 랩탑 이미지
    제외. 각 카드는 높이 고정(h-64) + 원본 비율(`aspect-*`)을 유지해 너비가 자연스럽게
    달라지는 필름스트립 형태(바로 전 커밋에서 고친 "비율이 맞지 않는" 문제가 스크롤
    레이아웃에서도 재발하지 않도록 함). `snap-x snap-mandatory`로 스크롤 스냅 적용,
    스크롤바는 `[scrollbar-width:none]`·`[&::-webkit-scrollbar]:hidden`로 숨김(플러그인
    설치 없이 순수 Tailwind 임의 속성으로 처리 — `scrollbar-hide` 같은 미설치 플러그인
    클래스명을 실수로 쓰지 않도록 직접 확인). 스크롤 시작/끝단에 컨테이너 max-width(80rem)에
    맞춘 여백 스페이서를 넣어 카드 정렬이 상단 제목과 어긋나지 않도록 함
  - `apps/cnbiz-web/public/images/showcase-media.jpg` 삭제 — 더 이상 참조하는 곳이 없어
    제거(고아 파일 방지)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 Playwright로 이미지 개수가 7장(기존 8장에서 랩탑 삭제)임을
  확인, `scrollLeft`를 직접 조작해 실제로 좌우 스크롤이 동작하고 이후 카드들이 정상
  노출됨을 스크린샷으로 확인, 데스크탑·모바일 양쪽에서 카드 비율이 잘림 없이 정상 유지됨을
  확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (8)

### 수정 (Fixed)

- **화면 쇼케이스 섹션 상단 3장의 이미지 비율이 어색하게 잘려 보이던 문제 수정**: 사용자가
  "비율이 맞지 않아서 이상해"라고 지적. 실제 원인은 서로 다른 원본 비율(랩탑 목업 1200×758
  ≈1.58:1, 가구/푸드 목업 1000×1022·1000×1010 ≈거의 정사각형)의 이미지를 전부 동일한
  `aspect-[4/3]` 박스에 `object-cover`로 욱여넣어, 특히 정사각형에 가까운 가구·푸드 이미지의
  위아래가 크게 잘려나가고 있었던 것
  - `apps/cnbiz-web/components/sections/ShowcaseSection.tsx` — 상단 3장 각각에 실제 원본
    비율과 정확히 일치하는 `aspect-[1200/758]`·`aspect-[1000/1022]`·`aspect-[1000/1010]`을
    지정해 크롭 없이 원본 그대로 표시. 그리드 컨테이너에 `items-start` 추가 — CSS Grid의
    기본 `align-items: stretch`가 각 카드를 같은 행의 가장 큰 카드 높이로 강제로 늘려
    `aspect-*` 지정을 무력화하는 것을 방지(각 카드가 자기 비율대로 자연스럽게 서로 다른
    높이를 갖도록 함)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 Playwright로 데스크탑(1440px)·모바일(390px) 스크린샷 확인 —
  랩탑 이미지는 가로로 넓게, 가구·푸드 이미지는 거의 정사각형으로 각각 원본 비율 그대로
  잘림 없이 표시됨을 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (7)

### 추가 (Added)

- **홈페이지 화면 쇼케이스 섹션에 이미지 5장 추가**: 사용자가 추가로 업로드한 5장은 앞서 넣은
  3장(더미 텍스트 목업)과 달리 삼성·배달앱·"Tingle"·"LaserPecker"·"KMAC" 등 **실제로 식별
  가능한 다른 회사의 브랜드/제품 화면**이 그대로 담겨 있어, 그대로 쓰면 "CNBIZ가 이 회사들
  작업을 했다"는 오해를 살 수 있음을 먼저 안내. 사용자가 위험을 인지한 상태에서 "그대로
  선명하게 장식으로 추가"를 명시적으로 선택해 진행
  - `sharp`로 원본(800×600 PNG) 리사이즈·JPEG 압축(품질 82) 후
    `apps/cnbiz-web/public/images/showcase-wall-{1..5}.jpg`에 저장(각 106~135KB)
  - `apps/cnbiz-web/components/sections/ShowcaseSection.tsx` — 기존 3장(기울어진 콜라주) 아래
    두 번째 그리드(3+2열, 회전 없이 카드형)로 5장 추가. 특정 브랜드명을 언급하는 캡션 없이
    기존과 동일하게 일반적인 alt 텍스트만 사용(포트폴리오 사례로 표기하지 않음)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 Playwright로 8장 전체(기존 3장 + 신규 5장)가 데스크탑·
  모바일 양쪽에서 깨짐 없이 정상 렌더링되는지 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (6)

### 추가 (Added)

- **홈페이지에 화면 쇼케이스 섹션 신규 추가**: 사용자가 업로드한 3장의 이미지(미디어/스트리밍
  사이트·가구 쇼핑몰·푸드 브랜드 화면을 보여주는 노트북·태블릿·폰 목업 사진)를 추가해달라는
  요청. 이미지 속 텍스트가 의미 없는 더미 텍스트로 채워져 있어 실제 CNBIZ 프로젝트 스크린샷이
  아닌 디자인 목업/스톡 이미지로 판단, "실제 사례 없이 지어내지 않는다"는 기존 원칙에 따라
  사용자에게 용도를 확인 — 포트폴리오 사례로 넣지 않고, 순수 장식/배경 이미지로만 쓰기로 확정
  - `sharp`로 원본 이미지를 리사이즈·JPEG 압축(품질 78, mozjpeg) 후
    `apps/cnbiz-web/public/images/showcase-{media,furniture,food}.jpg`에 저장(각 50~68KB,
    CNBIZ_RULES.md 5.4 "최적화된 이미지만 포함" 준수)
  - `apps/cnbiz-web/components/sections/ShowcaseSection.tsx`(신규) — `next/image`로 3장을
    살짝 기울어진 카드 콜라주로 배치(호버 시 정렬), 특정 고객사·프로젝트를 지칭하지 않는
    일반적인 카피("산업별로 다른 디지털 경험을 설계합니다")만 사용해 실제 포트폴리오 사례로
    오인되지 않도록 함
  - `apps/cnbiz-web/app/page.tsx` — FAQSection과 CTASection 사이에 배치, 배경 교차 순서에
    맞춰 CTASection의 `blendFrom`을 Home 한정으로 `white`→`alt`로 조정

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 데스크탑(1440px) 스크린샷으로 3장 콜라주 레이아웃·섹션 전환
  블렌드 확인. 모바일(390px) 풀페이지 스크린샷에서 이미지 영역이 비어 보이는 현상을 발견해
  조사한 결과, 실제 렌더링 결함이 아니라 `next/image`의 기본 지연 로딩(below-the-fold lazy
  load)으로 인해 스크린샷 캡처 시점에 아직 로드되지 않은 것이었음을
  `naturalWidth`(0 → 스크롤 후 390) 비교로 확인, 실제 스크롤 시 정상 로드됨을 재확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

---

## 2026-08-25 (5)

### 변경 (Changed)

- **CNBIZ Website — 사이트 전체 CTA를 "AI 툴 판매" 느낌에서 "개발/컨설팅 업체 문의"로 재정렬**:
  사용자가 하단 CTA 배너를 가리키며 "AI툴을 도입하는 문의 같아 개발업체가 아니구"라고 지적.
  실제로 확인해보니 문제가 배너 하나가 아니라 구조적이었음 — 헤더의 유일한 버튼, 모바일
  메뉴 버튼, 4개 페이지 하단 CTA 배너가 전부 외부 AI 홈페이지 제작 툴(cnbiz.ai.kr)로만
  연결되어 있었고, 정작 실제 문의 폼이 있는 `/contact`는 헤더·푸터 어디에도 링크되어 있지
  않았음. `lib/links.ts`에는 "모든 'start a project' CTA는 의도적으로 cnbiz.ai.kr로
  보낸다"는 기존 설계 의도가 문서화돼 있어, 이를 뒤집는 결정이라 사용자에게 방향(문의하기를
  주 CTA로, AI 홈페이지 제작은 보조 링크로 / 기존 유지 / 링크만 추가)을 확인 후 진행
  - `apps/cnbiz-web/components/layout/Header.tsx` — nav에 "문의하기"(`/contact`) 추가,
    유일한 버튼을 "AI 홈페이지 무료 제작"(외부)에서 "프로젝트 문의하기"(`/contact`)로 교체
  - `apps/cnbiz-web/components/layout/MobileMenu.tsx` — 하단 버튼도 동일하게 `/contact`로 교체
  - `apps/cnbiz-web/components/layout/Footer.tsx` — 고객지원 목록에 "문의하기" 추가
  - `apps/cnbiz-web/components/sections/CTASection.tsx`(Home·About·Services·Portfolio 4개
    페이지 공유) — 배지·제목·본문을 "AI가 홈페이지를 자동으로 제작해드립니다"에서 "프로젝트를
    상담해보세요"로 교체, 주 버튼을 `/contact`로 변경. AI 홈페이지 제작 서비스는 버튼이 아닌
    하단의 작은 텍스트 링크("간단한 홈페이지가 빠르게 필요하다면 ... 이용해보세요")로 축소해
    여전히 안내하되 주 메시지를 가리지 않도록 함
  - `apps/cnbiz-web/lib/links.ts` — "모든 CTA가 여기로 향한다"던 기존 주석을 "보조·opt-in
    링크로만 노출한다"는 새 의도로 갱신(코드 동작을 설명하는 주석을 실제 동작과 다시 일치시킴)
  - `HeroSection.tsx`의 2번째 버튼(AI 홈페이지 무료 제작, 보조 버튼)은 변경하지 않음 — 이미
    "서비스 알아보기"가 주 버튼이라 문제 없는 것으로 판단, 요청 범위(하단 CTA 배너) 밖

### 수정 (Fixed)

- **모바일 메뉴 드로어가 뷰포트 전체가 아니라 헤더 높이(64px)로 잘려 사실상 열리지 않던
  실제 버그 발견·수정**: 위 Header 변경을 모바일 뷰포트에서 스크린샷으로 검증하던 중,
  햄버거 버튼을 눌러도 메뉴가 전혀 나타나지 않는 것을 재현. `getBoundingClientRect()`로
  직접 측정한 결과 드로어의 `position: fixed; inset: 0` 요소가 실제로는 `{width:390,
  height:64}`로만 렌더링되고 있었음 — 원인은 Header의 `backdrop-blur-sm`(backdrop-filter)이
  CSS 스펙상 `position: fixed` 후손 요소의 containing block이 되어, 뷰포트 전체가 아니라
  **Header 자신의 박스 크기**로 드로어를 가둬버리는 것이었다(잘 알려진 CSS 함정). Header의
  `backdrop-blur-sm`·`MobileDrawer`의 `fixed inset-0` 둘 다 이번 세션 이전부터 있던 코드라,
  **실제 서비스에서 지금까지 모바일 메뉴가 정상적으로 열린 적이 없었을 가능성이 높음**
  - `packages/layout-primitives/src/MobileDrawer.tsx` — `createPortal`로 드로어를
    `document.body`에 직접 마운트하도록 변경, Header(또는 앞으로 filter 계열 스타일을 가질
    수 있는 다른 조상 요소)의 containing block 영향을 원천적으로 받지 않도록 함. SSR
    안전성을 위해 `mounted` state로 클라이언트 마운트 이후에만 포탈 렌더링

### 검증 (Verified)

- 수정 전 실제 재현: Playwright로 모바일(390px) 뷰포트에서 햄버거 버튼 클릭 →
  `[role="dialog"]`의 `getBoundingClientRect()`가 `{width:390, height:64}`로 헤더 높이에
  갇혀 있음을 직접 측정해 확인(스크린샷에서도 드로어 없이 원래 페이지만 보임)
  - `packages/layout-primitives`의 `react`만 있던 `peerDependencies`에 `react-dom`을 함께
    추가하려 했으나, `package.json` 수정은 AGENTS.md 승인 필요 항목이라 되돌림 — npm
    workspaces 호이스팅으로 `react-dom`은 선언 없이도 정상 resolve됨을 확인
- 수정 후 재검증: 동일 시나리오에서 `getBoundingClientRect()`가 `{width:390, height:844}`
  (전체 뷰포트)로 정상 확인, 스크린샷으로 4개 nav 링크 + "프로젝트 문의하기" 버튼이 흰
  드로어 패널에 정상 표시됨을 확인
- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 5개 공개 페이지 200 확인, 데스크탑 스크린샷으로 헤더
  버튼("프로젝트 문의하기")·CTA 배너 새 문구·푸터 "문의하기" 링크가 의도대로 반영됐는지
  확인, 콘솔 에러는 기존에 이미 문서화된 401(`/api/auth/me`, 비로그인 방문자 정상 동작)·
  404(파비콘 미수령) 외 신규 발생 없음을 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25

### 변경 (Changed)

- **CNBIZ Website(cnbiz.kr) 전체 디자인 톤을 심플하고 세련되게 정리**: 페이지별 개별 수정이 아니라
  전 페이지가 공유하는 공용 컴포넌트(`packages/ui`·`packages/layout-primitives`)를 다듬어
  5개 공개 페이지(홈·회사소개·사업소개·포트폴리오·문의) 전체에 일관되게 반영. 색상 팔레트·
  타이포그래피 스케일·레이아웃 그리드는 `DESIGN_SYSTEM.md`/`CNBIZ_RULES.md` 기준을 그대로
  유지하고, 카드·버튼·프로세스 스텝의 시각적 무게감만 정제
  - `packages/ui/src/Card.tsx` — 모든 카드에 반복되던 무거운 `shadow-md`를 옅은 틴트 섀도우
    (`shadow-sm shadow-slate-900/5`)와 더 은은한 보더(`border-slate-200/70`)로 교체해 플랫하고
    절제된 인상으로 정리. `transition-shadow` 추가로 호버 인터랙션이 부드럽게 이어지도록 함
  - `packages/ui/src/Button.tsx` — Primary 버튼에 은은한 컬러 섀도우(`shadow-primary/25`)와
    호버 시 미세한 상승감을 추가하고, 클릭 시 `active:scale-[0.98]`로 눌림 피드백을 더해 평면적으로
    보이던 버튼에 입체감을 보강. Secondary 버튼은 호버 시 보더 색상도 함께 진해지도록 보강
  - `apps/cnbiz-web/components/sections/{AboutProcessSection,ServiceProcessSection}.tsx` —
    공용 `Card`를 쓰지 않고 각자 중복 마크업으로 카드를 직접 그리고 있었고, 큼직하게 흐려진
    숫자(`text-2xl font-bold text-primary/40`)가 다소 템플릿처럼 보이던 것을 공용 `Card` 재사용 +
    작은 원형 배지(primary 배경·흰 숫자)로 교체. `ContactProcessSection`의 기존 원형 배지
    스타일과 통일되어 서비스 도입 프로세스·회사소개 협업 방식·문의 절차 3곳의 스텝 표기가
    시각적으로 하나의 언어로 정리됨
  - `apps/cnbiz-web/components/sections/ServicesOverviewSection.tsx` — 클릭 가능한 서비스 카드에
    호버 시 미세한 상승(`-translate-y-0.5`)과 섀도우 강조를 추가해 클릭 가능함을 더 명확히 전달
  - `apps/cnbiz-web/components/sections/FAQSection.tsx` — 아코디언 컨테이너 섀도우를 Card와
    동일한 톤으로 맞추고, 각 질문 행에 호버 배경(`hover:bg-slate-50`)을 추가해 인터랙션 피드백
    보강. `overflow-hidden`으로 호버 배경이 둥근 모서리 밖으로 새지 않도록 처리
  - 색상 토큰·섹션 패딩·그리드 구조·문구는 전혀 변경하지 않음(순수 시각적 정제, 콘텐츠·정보
    구조 무변경)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과 — 5개 공개
  페이지(`/`·`/about`·`/services`·`/portfolio`·`/contact`) 전부 정적 라우트로 정상 생성
- 프로덕션 빌드(`next start`)를 로컬에 띄워 5개 페이지 전체 200 응답 확인, Playwright로
  데스크탑(1440px)·모바일(390px) 스크린샷을 촬영해 카드 섀도우·버튼·프로세스 스텝 배지가
  의도대로 일관되게 반영됐는지, 레이아웃이 깨지지 않았는지 육안으로 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (2)

### 추가 (Added)

- **홈페이지(`/`) 및 회사소개(`/about`) 시각 아이덴티티 보강**: 사용자가 제공한 두 레퍼런스
  디자인(IAM 보안 솔루션 업체의 다크 그라디언트 히어로·허브형 다이어그램·제품 카드 구성 +
  K-뉴딜 아카데미의 밝고 부드러운 글로시 카드 톤)을 검토한 뒤, 실제 로고·사례·통계 등
  보유하지 않은 콘텐츠(파트너사 로고, 지도, 영상, SNS 갤러리)는 지어내지 않고 제외하는
  대신, CNBIZ의 기존 색상 팔레트(blue-600/slate-900)와 실제 서비스·메시지만으로 두
  레퍼런스의 구조적 특징(그라디언트 리본 히어로, 허브-스포크 다이어그램, 아이콘 카드,
  큰 그라디언트 텍스트 디바이더, 강조 테두리 CTA 카드)을 재구성
  - `apps/cnbiz-web/components/icons/ServiceIcons.tsx`(신규) — 컨설팅·AI/ML·개발·클라우드
    4개 서비스용 인라인 SVG 아이콘(외부 아이콘 라이브러리 미사용, `aria-hidden` 적용).
    허브 다이어그램과 서비스 카드 두 곳에서 재사용해 시각적 언어를 통일
  - `apps/cnbiz-web/components/sections/ApproachMapSection.tsx`(신규) — 4가지 실제 서비스가
    "CNBIZ" 허브로 모여 "고객의 지속가능한 성장"으로 이어지는 허브-스포크 다이어그램.
    데스크탑은 좌-허브-우 가로 배치 + 점선 커넥터, 모바일은 세로 스택 + 세로 점선으로
    자연스럽게 축소(레이아웃 붕괴 없이 반응형 처리)
  - `apps/cnbiz-web/components/sections/BrandStatementSection.tsx`(신규) — "Digital
    Transformation Partner" 그라디언트 텍스트 디바이더(순수 CSS `bg-clip-text`, 이미지·폰트
    추가 없음)
  - `apps/cnbiz-web/components/sections/HeroSection.tsx` — 기존 블러 원형 장식 위에 대각선
    그라디언트 "리본" SVG(선형 그라디언트 + Gaussian blur 필터, 순수 벡터로 구현해 이미지
    에셋 추가 없음)를 레이어로 추가, `lg` 이상에서만 노출해 모바일 성능·가독성에 영향 없음
  - `apps/cnbiz-web/components/sections/CTASection.tsx` — 다크 배경 위에 테두리·글로우가 있는
    "떠 있는 카드" 형태로 교체(레퍼런스의 강조 CTA 박스 패턴). Home·About·Services·Portfolio
    4개 페이지가 이 컴포넌트를 공유하므로 한 번의 수정으로 전체에 반영됨
  - `apps/cnbiz-web/components/sections/{ValuesSection,MissionVisionSection}.tsx` — 각각
    Home·About 페이지에서 동일한 4가지 핵심가치(전문성·신뢰성·혁신성·파트너십)를 표시하던
    기존 중복 컴포넌트 두 곳 모두에 아이콘 배지(그라디언트 원형 배경)를 추가해 일관되게 보강.
    두 컴포넌트가 원래 콘텐츠까지 중복 구현되어 있었음을 확인했으나, 공용 컴포넌트로의 병합은
    이번 요청 범위를 벗어난 구조 변경이라 시각적 보강만 동일하게 적용
  - `apps/cnbiz-web/components/sections/ServicesOverviewSection.tsx` — 서비스 카드에 허브
    다이어그램과 동일한 아이콘 배지를 추가해 개념도(다이어그램)와 상세 카드가 같은 아이콘
    언어로 이어지도록 함
  - `apps/cnbiz-web/app/page.tsx` — 신규 섹션 반영해 Hero → ApproachMap → Values →
    BrandStatement → ServicesOverview → FAQ → CTA 순으로 재구성. CNBIZ_RULES.md의
    "섹션은 white/slate-50/slate-900 배경을 교차한다" 원칙에 맞춰 각 섹션 배경을
    dark→white→alt→white→alt→white→dark로 조정(연속된 동일 배경 없음)
  - 파트너사 로고·지도·통계·영상·SNS 갤러리 등 실제 자료가 필요한 섹션은 추가하지 않음
    (WBS 기준 관련 자료 TODO 상태 유지, 지어내지 않음)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과 — 5개 공개
  페이지 전부 정적 라우트로 정상 생성
- 프로덕션 빌드(`next start`)를 로컬에 띄워 5개 페이지 200 응답 확인, Playwright로
  데스크탑(1440px)·모바일(390px) 스크린샷을 촬영해 허브 다이어그램의 데스크탑 가로
  배치·모바일 세로 스택 전환, 그라디언트 텍스트, Hero 리본 그래픽, CTA 카드, 아이콘 배지가
  의도대로 렌더링되는지 육안 확인
- Home 페이지의 `ValuesSection`만 아이콘을 추가했다가 About 페이지가 별도의
  `MissionVisionSection`(동일 콘텐츠의 중복 구현)을 쓰고 있어 아이콘이 반영되지 않은 것을
  스크린샷 비교 중 발견, 동일하게 보강해 재검증
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (4)

### 추가 (Added)

- **CNBIZ Website — 색감·전환 조화 보강 + Tailwind 스캔 범위 누락 버그 수정**: 사용자가 제공한
  IAM 레퍼런스를 다시 언급하며 "조화롭고 이쁘다"고 평가, 어느 요소를 개선할지 3가지(섹션 간
  그라디언트 전환·아이콘 파스텔 일러스트화·전반적 화사한 색감)를 모두 반영
  - `packages/layout-primitives/src/Section.tsx` — `blendFrom` prop(신규) 추가. 값이 있으면
    섹션 상단에 이전 섹션 색상에서 투명으로 옅어지는 그라디언트 오버레이를 렌더링해, 지금까지
    white/slate-50/slate-900이 섹션마다 뚝 끊기던 경계를 부드럽게 이어지도록 함(교차 배경
    자체는 CNBIZ_RULES.md 원칙 그대로 유지, 경계 처리만 보강). 5개 공개 페이지의 섹션
    컴포넌트 전부(`ApproachMapSection`·`ValuesSection`·`MissionVisionSection`·
    `BrandStatementSection`·`FAQSection`·`CompanyOverviewSection`·`AboutProcessSection`·
    `ServicesDetailSection`·`ServiceProcessSection`·`PortfolioPlaceholderSection`·
    `ContactProcessSection`·`ContactForm`)에 실제 앞뒤 섹션 배경에 맞는 `blendFrom` 값 적용.
    여러 페이지에서 재사용되는 `ServicesOverviewSection`·`CTASection`은 `blendFrom`을 prop으로
    받아 각 페이지(`app/*/page.tsx`)가 실제 이전 섹션 색상에 맞는 값을 전달하도록 배선
  - `packages/ui/src/IconBadge.tsx`(신규) — blue/indigo/violet/cyan 4가지 파스텔 그라디언트
    톤을 지원하는 공용 아이콘 배지 컴포넌트(다크 배경용 `onDark` variant 포함). 기존에
    8곳 넘게 반복되던 "단색 블루 그라디언트 원형 아이콘 배경" 마크업을 대체
  - 4대 서비스(컨설팅·AI/ML·개발·클라우드)·4대 핵심가치(전문성·신뢰성·혁신성·파트너십)에
    각각 고유한 파스텔 톤(indigo/violet/blue/cyan)을 부여하고, `HeroSection`(Core Services
    패널)·`ApproachMapSection`(허브 다이어그램)·`ServicesOverviewSection`(서비스 카드)·
    `ValuesSection`/`MissionVisionSection`(핵심가치 카드) 전체에서 동일하게 재사용 — 같은
    서비스는 사이트 어디서 보여도 항상 같은 색으로 나타나 "색으로 구분되는 하나의 체계"가 됨
  - `BrandStatementSection`의 그라디언트 텍스트에 `indigo-500` 중간 색상 추가, `CTASection`·
    `HeroSection`의 배경 블러 장식에 인디고 톤을 살짝 섞어 다크 섹션에도 같은 색 언어가
    이어지도록 보강

### 수정 (Fixed)

- **`packages/ui`·`packages/layout-primitives` 소스가 Tailwind 스캔 대상에서 완전히
  빠져 있던 버그 발견·수정**: 이번 작업 중 섹션 전환 그라디언트가 브라우저에 전혀 렌더링되지
  않는 것을 실제로 재현(DOM에 클래스는 붙어 있는데 `getComputedStyle().background`가
  빈 값)해 원인을 추적한 결과, `apps/cnbiz-web/app/globals.css`가 Tailwind v4 콘텐츠 스캔
  경로에 워크스페이스 패키지(`packages/ui`, `packages/layout-primitives`)를 전혀 포함하고
  있지 않았음을 확인 — **해당 패키지에서만 쓰이고 `apps/cnbiz-web` 소스에 동일 문자열이
  우연히 존재하지 않는 모든 Tailwind 클래스는 이번 세션 첫 커밋(`Button.tsx`의
  `active:scale-[0.98]` 등)부터 지금까지 단 한 번도 실제 CSS로 생성된 적이 없었다**(빌드는
  통과하지만 스타일이 조용히 무시되는 종류의 결함이라 `tsc`/`lint`/`build` 어느 것으로도
  잡히지 않고, 이전 스크린샷 검증에서도 다른 유틸리티 클래스(`shadow-sm` 등 앱 소스에도
  이미 존재하는 흔한 클래스)가 우연히 정상 렌더링되어 눈에 띄지 않았던 것으로 확인)
  - `apps/cnbiz-web/app/globals.css` — `@source "../../../packages/**/*.{ts,tsx}";` 추가해
    워크스페이스 패키지 전체를 Tailwind 콘텐츠 스캔 대상에 명시적으로 포함

### 검증 (Verified)

- 수정 전 실제 재현: `active:scale-[0.98]`(`Button.tsx`, 이번 세션 첫 커밋에서 추가)·
  `from-slate-900`(신규 blend 오버레이)·`indigo-300`(신규 `IconBadge`) 등 패키지 전용
  클래스가 빌드된 CSS 번들(`.next/static/chunks/*.css`)에 단 하나도 존재하지 않음을
  `grep`으로 직접 확인
- `@source` 추가 후 `.next` 삭제 → 클린 재빌드 → 동일 클래스들이 CSS 번들에 정상 생성됨을
  재확인(`from-slate-900`·`from-white`·`indigo-300`·`active\:scale-\[0\.98\]` 전부 발견)
- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 5개 공개 페이지 전부 200 확인, Playwright로 데스크탑(1440px)·
  모바일(390px) 스크린샷 촬영 — 섹션 경계가 실제로 부드럽게 블렌드되는지, 4대 서비스·4대
  핵심가치 아이콘이 페이지 전체에서 일관된 색으로 나타나는지, 레이아웃 깨짐이 없는지 육안 확인
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-25 (3)

### 수정 (Fixed)

- **홈페이지 메인 배너(Hero) 우측이 허전해 보인다는 사용자 피드백 반영**: 텍스트 블록이
  왼쪽에만 있고 데스크탑 화면의 오른쪽 절반이 배경 장식(블러·리본)만 있어 비어 보이던 것을,
  실제 콘텐츠로 채운 우측 글래스 패널로 보강. 새 사실이나 수치를 지어내지 않고 이미 확정된
  정보만 재사용(4대 핵심 서비스는 `ServicesOverviewSection`과 동일한 목록·아이콘, "영업일
  기준 24시간 이내 답변"은 `ContactHeroSection`에 이미 있던 문구를 그대로 재사용)
  - `apps/cnbiz-web/components/sections/HeroSection.tsx` — 좌측 텍스트 + 우측 "Core
    Services" 글래스 카드(반투명 배경·블러·테두리, 4개 서비스 아이콘 타일 2×2 + 하단 응답
    시간 안내)로 구성된 2단 그리드로 재구성. 우측 패널은 `lg` 이상에서만 노출(`hidden
    lg:block`)해 모바일 레이아웃은 기존과 동일하게 유지

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- 프로덕션 빌드를 로컬에 띄워 Playwright로 데스크탑(1440px)·모바일(390px) 스크린샷 확인 —
  데스크탑은 우측 패널이 정상 렌더링되어 여백이 채워짐을 확인, 모바일은 패널이 숨겨지고
  기존 레이아웃이 그대로 유지됨을 확인(회귀 없음)
- 검증에 사용한 프로덕션 서버·스크린샷 파일은 검증 후 정리(저장소에 포함되지 않음)

## 2026-08-24 (13)

### 추가 (Added)

- **cnbiz.kr `/contact` 페이지 개선**: "의뢰자용 접수 홈페이지 디자인"을 이번 세션에서 만든
  Design Automation 체인(`/developer/design`)으로 먼저 시도했으나, 이 환경에
  `ANTHROPIC_API_KEY`가 없어 요구사항을 반영하지 못하는 범용 템플릿 폴백만 나오는 것을
  실제로 확인 — 사용자 확인 후 카피라이터·디자이너 역할로 직접 작업하는 방식으로 전환.
  신뢰 요소 부족·폼 완료율이라는 실제 문제를 대상으로, 확정되지 않은 사실(전화번호·주소·
  운영시간)은 지어내지 않고 이미 검증된 사실(영업일 24시간 내 응답, 5단계 도입
  프로세스 — `ServiceProcessSection.tsx`와 동일한 문구 재사용)만 활용해 개선
  - `apps/cnbiz-web/components/sections/ContactHeroSection.tsx` — 히어로 하단에
    "⏱ 영업일 기준 24시간 이내 답변드립니다" 배지 추가(응답 지연에 대한 불안 완화)
  - `apps/cnbiz-web/components/sections/ContactProcessSection.tsx`(신규) — 폼 진입 전 문의
    처리 절차를 4단계로 짧게 안내(상담 신청→요구사항 분석→제안 및 견적→프로젝트 착수).
    `ServiceProcessSection.tsx`의 앞 4단계와 동일한 사실을 재사용, 새 정책·수치 없음
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — 폼 필드를 "담당자 정보"(담당자명·
    회사명·이메일·연락처)·"프로젝트 정보"(희망 사이트 유형·예산·문의 내용) 2개 그룹으로
    시각적으로 구분(구분선 + 소제목), 필드·검증 로직·제출 로직은 무변경. 제출 완료 메시지에
    24시간 응답 정책과 다음 단계(상담)를 명시해 제출 직후의 불확실성 해소
  - `apps/cnbiz-web/app/contact/page.tsx` — `ContactProcessSection`을 Hero와 Form 사이에 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과
- Playwright로 데스크탑(1440px)·모바일(390px) 렌더링 확인(배지·4단계 프로세스·그룹화된
  폼 전부 정상 표시), 실제 폼 제출 → 성공 상태 화면에서 새 안내 문구 정상 표시 확인
  - 세션 진행 중 이전 답변이 "API Error: Connection lost mid-response" 메시지로 끊긴 적이
    있었으나 코드 오류가 아닌 세션 연결 문제였음을 확인(작업한 파일은 디스크에 정상
    저장돼 있어 유실 없이 이어서 진행)
  - 검증에 사용한 dev 서버·QA 전용 fs-fallback 계정·임시 Playwright 스크립트·`.next` 빌드
    캐시·Design Automation 체인 테스트 산출물(시뮬레이션 Design Plan 1건)은 검증 후 전부
    종료·삭제

---

## 2026-08-24 (12)

### 추가 (Added)

- **Visual Editor — "AI로 수정 요청" (버튼·애니메이션 등 구조적 변경)**: 색상·여백처럼
  기계적인 값 변경으로는 안 되는 요청("이 버튼에 호버 애니메이션 추가해줘")을 자연어로
  입력하면 Claude가 파일 전체를 다시 써서 제안한다. 색상/여백 편집과 달리 AI가 파일
  구조 자체를 재작성하는 것이라 문법 오류·의도치 않은 변경으로 실제 코드가 깨질 위험이
  있어, **응답을 바로 저장하지 않고 "변경 전 / AI 제안" 미리보기를 먼저 보여준 뒤 사용자가
  "적용"을 눌러야만 실제 파일에 저장**된다("적용 전 미리보기" 방식을 선택 — 즉시 저장
  방식과의 차이를 설명한 뒤 사용자가 이 방식으로 확정)
  - `packages/dev-inspector/src/routes/ai-edit.ts`(신규) — `POST
    /api/dev-inspector/ai-edit`. `resolveSafeSourcePath()`로 파일 검증 후, 이 모노레포의
    다른 Anthropic 호출(`lib/ai-analysis/vision.ts`, `packages/cli/.../anthropic.ts`)과
    동일하게 raw fetch로 Messages API를 직접 호출한다(SDK 미설치 상태 유지, 새 의존성
    추가 없음). 코드를 다시 쓰는 작업이라 정확성이 중요해 모델은 `claude-opus-5`를
    사용(다른 호출들의 `claude-sonnet-5`보다 상위 모델 — 코드 생성/수정은 판단 난이도가
    더 높다고 보고 의도적으로 다르게 선택). 파일에는 쓰지 않고 `{originalContent,
    proposedContent}`만 반환. `ANTHROPIC_API_KEY` 미설정 시 `not-configured`로 명확히 응답
  - `packages/dev-inspector/src/routes/save-file.ts`(신규) — `POST
    /api/dev-inspector/save-file`. 미리보기를 확인한 사용자가 "적용"을 눌렀을 때만
    호출되는 적용 단계. `save-style`처럼 속성 일부만 바꾸는 게 아니라 파일 전체 내용을
    그대로 덮어쓴다
  - `packages/dev-inspector/src/server.ts`·`apps/cnbiz-web/app/api/dev-inspector/
    {ai-edit,save-file}/route.ts` — 기존 save-* 라우트와 동일한 얇은 재노출 wiring
  - `packages/dev-inspector/src/EditPanel.tsx` — "코드 에디터에서 열기" 아래에 "🤖 AI로
    수정 요청" textarea + 버튼 추가. 요청 성공 시 패널이 640px로 넓어지며 "변경 전"/"AI
    제안(변경 후)" 코드 블록을 스크롤 가능한 `<pre>`로 나란히 보여주고, "적용"/"취소"
    버튼으로 이어진다. "적용"이 성공하면 파일 전체가 바뀌어 색상/여백처럼 DOM을 직접
    미리보기할 수 없으므로 `window.location.reload()`로 새로고침해 Next.js가 새 파일
    내용을 그대로 다시 렌더링하게 한다
  - `apps/cnbiz-web/.env.example` — `ANTHROPIC_API_KEY` 설명에 이 기능도 재사용한다는 내용
    추가(신규 변수 아님, 기존 vision.ts와 동일한 키 재사용)

### 수정 (Fixed)

- **ai-edit 핸들러의 검증 순서 버그**: 최초 구현은 `ANTHROPIC_API_KEY` 존재 여부를 요청
  본문 파싱·파일 안전성 검증보다 먼저 확인하고 있어, 키가 없는 환경에서는 잘못된
  파일 경로(`../../../etc/passwd` 등)나 빈 요청을 보내도 항상 `not-configured`만 반환하고
  `resolveSafeSourcePath()`의 실제 검증 로직을 전혀 거치지 않는 것을 검증 중 발견. 키
  설정 여부와 무관하게 입력 검증이 항상 먼저 실행되도록(defense in depth, 다른 save-*
  핸들러와 동일한 순서) 재배치

### 검증 (Verified)

- `npx tsc --noEmit`(dev-inspector 패키지·cnbiz-web 양쪽 0 errors), `npm run lint`(0
  errors), `npm run build` 통과(`/api/dev-inspector/ai-edit`·`/api/dev-inspector/save-file`
  라우트 정상 생성 확인)
- `npx vitest run tests/auth/`(8 files, 116 tests 전부 통과, 회귀 없음)
- **API 검증 순서**: curl로 `{file 없음}`·`{instruction 없음}` → `invalid-request`(400),
  `../../../etc/passwd` → `invalid-file`(400), 유효한 파일+요청이지만 키 없음 →
  `not-configured`(400) 순서로 정확히 분기됨을 확인(수정 전에는 전부 `not-configured`로만
  응답하던 버그를 재현 후 수정 확인)
  - 이 실행 환경에 `ANTHROPIC_API_KEY`가 없어 **실제 AI 응답을 받는 성공 경로는 검증하지
    못했다** — `not-configured` 폴백 경로까지만 실제로 검증됨(정직하게 명시)
- **UI 동작(Playwright)**: 편집 패널에 AI 요청 textarea·버튼이 정상 렌더링됨을 확인, 요청
  전송 후 `ANTHROPIC_API_KEY` 미설정 오류 메시지가 패널에 정확히 표시됨을 확인
- **적용 플로우(API 응답을 Playwright로 모킹해 검증)**: ai-edit·save-file 두 API를
  가짜 응답으로 가로채(실제 파일은 전혀 건드리지 않음) "변경 전"/"AI 제안" 코드 블록과
  적용/취소 버튼이 정확히 렌더링됨을 확인, "적용" 클릭 시 save-file이 정확한 파일 경로와
  AI가 제안한 전체 내용으로 호출됨을 확인(요청 body를 가로채 실제 전송된
  content에 제안된 변경사항이 포함돼 있음을 문자열 검사로 확인)
  - 검증에 사용한 dev 서버·임시 Playwright 스크립트·`.next` 빌드 캐시는 검증 후 전부
    종료·삭제. 실제 소스 파일은 이번 검증 과정에서 단 한 번도 수정되지 않았음을 `git
    status`로 확인(모킹된 API만 사용, 실제 파일 write 없음)

---

## 2026-08-24 (11)

### 추가 (Added)

- **Visual Editor에 "코드 에디터에서 열기" 버튼 추가**: 화면 라벨에서 파일 경로를 감춘
  직후((10)번 항목) "그럼 코드 에디터로 수정하려면 결국 파일을 직접 찾아야 하는 거 아니냐"는
  지적을 받아, 편집 패널에 버튼을 추가해 클릭 한 번으로 VS Code가 정확한 파일을 열도록 연결
  - `packages/dev-inspector/src/routes/open-in-editor.ts`(신규) — `GET
    /api/dev-inspector/open-in-editor?file=<상대경로>`. 기존 save-* 핸들러와 동일하게
    `resolveSafeSourcePath()`(경로 탈출 방지·`components/`·`app/` 하위 `.tsx`/`.jsx`만 허용·
    실존 파일만 허용)로 검증한 뒤, `vscode://file/<절대경로>` URI를 돌려준다.
    `NODE_ENV !== "development"`면 다른 핸들러와 동일하게 403
  - `packages/dev-inspector/src/server.ts` — `openInEditorHandler` export 추가
  - `apps/cnbiz-web/app/api/dev-inspector/open-in-editor/route.ts`(신규) — 기존 save-*
    라우트와 동일한 얇은 재노출 wiring 파일
  - `packages/dev-inspector/src/EditPanel.tsx` — "💻 코드 에디터에서 열기" 버튼을 "텍스트
    수정" 바로 아래 추가. 클릭 시 위 API를 호출해 받은 `editorUrl`로
    `window.location.href`를 이동시켜 OS의 `vscode://` 프로토콜 핸들러(VS Code 설치·URI
    핸들러 등록 필요)를 트리거한다

### 수정 (Fixed)

- **`/api/dev-inspector/**`(Visual Editor의 save-text/save-image/save-style + 방금 추가한
  open-in-editor)가 전부 RBAC에 의해 "developer" role 로그인을 요구하고 있어, 실사용
  경로(로그인하지 않은 공개 페이지 미리보기 위에서 쓰는 로컬 전용 도구)에서 항상 401로
  막히던 버그 발견·수정**: 위 기능을 실제 dev 서버에 대고 curl로 검증하던 중
  `{"success":false,"error":"로그인이 필요합니다."}`(401)을 재현 — `lib/auth/rbac.ts`가 명시적
  예외 목록에 없는 모든 `/api/**`를 기본적으로 "developer" 영역으로 게이팅하는데,
  `/api/dev-inspector`가 그 목록에 없었다. 즉 이번에 새로 만든 open-in-editor뿐 아니라
  **기존에 이미 배포돼 있던 save-text/save-image/save-style도 처음부터 로그인 없이는 전혀
  동작한 적이 없었던 것**으로 확인됨(각 핸들러 자체가 이미 `NODE_ENV !== "development"`면
  403을 반환하는 별도 방어선을 갖고 있어 프로덕션 노출 위험은 없었음)
  - `apps/cnbiz-web/lib/auth/rbac.ts` — `UNGATED_API_PREFIXES`에 `/api/dev-inspector` 추가.
    `/api/uploads`와 동일한 논리: 로컬 dev 서버에 접근 가능하다는 것 자체가 이미 그
    프로젝트 파일시스템 전체에 접근 가능하다는 뜻이라 RBAC로 추가 보호할 실익이 없고, 오히려
    실사용을 막고 있었다
  - `apps/cnbiz-web/tests/auth/rbac.test.ts` — `/api/dev-inspector/save-text`를 "developer"로
    단언하던 기존 테스트를 제거하고, save-text/save-image/save-style/open-in-editor 4개
    전부 `null`(비게이팅)을 단언하는 새 테스트로 교체

### 검증 (Verified)

- `npx tsc --noEmit`(dev-inspector 패키지·cnbiz-web 양쪽 0 errors), `npm run lint`(0 errors),
  `npm run build` 통과(`/api/dev-inspector/open-in-editor` 라우트 정상 생성 확인)
- `npx vitest run tests/auth/`(8 files, 116 tests 전부 통과, `proxy.test.ts` 41개 포함 —
  실제 미들웨어 동작까지 검증하는 테스트라 회귀 없음을 신뢰도 높게 확인)
- **RBAC 수정 전/후 실제 재현**: 수정 전 `curl`로 `GET /api/dev-inspector/open-in-editor`·
  `POST /api/dev-inspector/save-style`가 로그인 없이 매번 401로 막힘을 확인 → 수정 후 동일
  요청이 실제 핸들러 로직까지 도달해 정상 동작함을 확인(존재하지 않는 className으로
  save-style을 호출해 `{"success":false,"reason":"not-found"}"(200)`를 받아, 실제 파일을
  건드리지 않고도 요청이 인증 게이트를 통과해 핸들러까지 도달했음을 확인). 경로 탈출
  시도(`../../../etc/passwd`)·존재하지 않는 파일·필수 파라미터 누락은 여전히 각각
  `invalid-file`/`invalid-request`(400)로 정상 차단됨을 재확인
- Playwright로 실제 브라우저 조작 — 편집 패널에 "💻 코드 에디터에서 열기" 버튼이 정상
  렌더링됨을 확인, 버튼이 호출하는 것과 동일한 fetch를 브라우저 컨텍스트에서 직접 실행해
  `{success:true, editorUrl:"vscode://file//...HeroSection.tsx"}`를 받음을 확인(이 실행
  환경에는 VS Code가 없어 `vscode://` 프로토콜이 실제로 VS Code를 여는 것까지는 검증하지
  못함 — URI 생성까지가 이 코드의 책임 범위이고, 그 이후는 OS·브라우저·VS Code 설치 여부에
  달려있음)
  - 검증에 사용한 dev 서버·임시 Playwright 스크립트·`.next` 빌드 캐시는 검증 후 전부
    종료·삭제

---

## 2026-08-24 (10)

### 변경 (Changed)

- **Visual Editor — 화면에 노출되는 기술적 표기(파일 경로) 제거, 사람이 읽는 이름으로 교체**:
  방금 상시 연결한 Visual Editor((9)번 항목)를 실제로 써보니 요소에 마우스를 올리거나
  선택할 때 `HeroSection · components/sections/HeroSection.tsx`처럼 소스 파일 경로가 그대로
  노출되어 비개발자에게는 낯설고 직관적이지 않았다("직관적으로 편집 가능하도록 개선할 수
  있어?"라는 요청에 "기술적 표기 감추기"를 선택). 파일 경로는 저장 API가 실제 파일을 찾는
  데 여전히 필요해 완전히 없애지는 않되, **화면(호버 라벨·선택 라벨·편집 패널 헤더)에는
  더 이상 노출하지 않고** 사람이 읽는 한글 이름만 보여주도록 변경
  - `packages/dev-inspector/src/component-marker.ts` — `componentMarker(id, file, label?)`에
    선택적 3번째 인자 `label` 추가, 있으면 `data-component-label` 속성으로 심음(없으면
    기존처럼 `id`로 폴백 — `components/developer/**`처럼 원래 기술적인 이름이 그대로
    보여도 무방한 곳은 수정할 필요 없음)
  - `packages/dev-inspector/src/DevInspectorOverlay.tsx` — 호버·선택 시 뜨는 라벨을
    `componentId · componentFile`에서 `displayLabel`(label 또는 id) 단독 표기로 교체.
    "블러(blur) 시 저장" 같은 개발자 용어도 "다른 곳을 클릭하면 저장"으로 함께 순화
  - `packages/dev-inspector/src/EditPanel.tsx` — 패널 헤더에서 파일 경로 줄 자체를 제거하고
    `displayLabel`만 표시(내부적으로 저장 요청에는 `componentFile`을 여전히 사용, 화면에만
    안 보이게 함)
  - `apps/cnbiz-web/components/sections/*.tsx`(16개 파일 전부) — 각 `componentMarker()`
    호출에 한글 이름 추가(예: HeroSection→"메인 히어로", ValuesSection→"핵심 가치",
    ContactForm→"문의 폼" 등). 레이아웃·로직은 무변경

### 검증 (Verified)

- `npx tsc --noEmit`(dev-inspector 패키지·cnbiz-web 양쪽 0 errors), `npm run lint`(0 errors),
  `npm run build` 통과
- Playwright로 실제 확인 — 편집 모드 켠 뒤 Hero 섹션 호버 시 라벨이 정확히 "메인 히어로"로
  표시되고, 화면에 보이는 텍스트(`innerText`) 전체를 검사해 `HeroSection.tsx` 같은 파일
  경로 문자열이 어디에도 나타나지 않음을 확인. 클릭 시 편집 패널 헤더에도 "메인 히어로"만
  표시되고 파일 경로 줄이 사라졌음을 스크린샷으로 확인
- **프로덕션 재확인**: `next build` → `next start`로 프로덕션 서버를 다시 띄워 "편집 모드"
  토글 버튼(실제 인터랙티브 UI)은 여전히 전혀 렌더링되지 않음을 확인. 다만 `data-component-*`
  속성 자체(파일 경로 포함)는 `componentMarker()`가 NODE_ENV와 무관하게 항상 DOM에 심는
  값이라 프로덕션 HTML 소스에도 계속 존재함을 확인했는데, 이는 이번 변경 이전부터
  `components/developer/**` 26개 파일에 이미 존재하던 동일한 동작이라(오버레이 UI 자체만
  개발 모드 전용으로 게이팅되고 마커 자체는 게이팅된 적이 없음) 이번 범위(화면에 보이는
  라벨 텍스트 순화)를 벗어나는 별개의 기존 특성으로 판단, 수정하지 않음
  - 검증에 사용한 dev/prod 서버·임시 Playwright 스크립트·`.next` 빌드 캐시는 검증 후 전부
    종료·삭제

---

## 2026-08-24 (9)

### 추가 (Added)

- **CNBIZ Website(cnbiz.kr) 공개 마케팅 페이지에 Visual Editor(`@cnbiz/dev-inspector`) 상시
  연결**: `packages/dev-inspector`는 이미 구현돼 있었지만(화면 요소를 클릭해 텍스트·이미지·
  색상·여백을 편집하면 실제 소스 파일에 저장되는 오버레이), `ai devmode` 실행 시에만
  일회성으로 `app/layout.tsx`에 삽입되는 방식이라 평소에는 꺼져 있었고, 그마저도 이
  오버레이가 요소를 찾는 데 쓰는 `data-component-id` 마커가 `components/sections/*`(Hero·
  Values·서비스 소개 등 실제 홈페이지 콘텐츠)에는 하나도 없어 붙여도 아무것도 선택할 수
  없는 상태였다("화면 보면서 편집 기능은 되어 있어?"라는 질문에 이 간극을 확인 후, "쉽게
  사용할 수 있도록 만들어달라"는 요청으로 두 가지를 모두 해결)
  - `apps/cnbiz-web/app/layout.tsx` — `<DevInspectorOverlay />`를 루트 레이아웃에 상시
    추가. 이 컴포넌트 자체가 `process.env.NODE_ENV !== "development"`면 렌더링하지 않고
    `null`을 반환하도록 이미 구현돼 있어(`packages/dev-inspector`), 별도의 조건부 렌더링
    코드 없이 그대로 추가해도 프로덕션 빌드·배포된 cnbiz.kr에는 어떤 영향도 주지 않는다
  - `apps/cnbiz-web/components/sections/*.tsx`(16개 파일 전부: Hero·Values·
    CompanyOverview·MissionVision·AboutProcess·ServicesHero·ServicesOverview·
    ServicesDetail·ServiceProcess·PortfolioHero·PortfolioPlaceholder·ContactHero·
    ContactForm·CTA·FAQ) — 각 컴포넌트의 최상위 `<Section>` 요소에
    `componentMarker(컴포넌트명, 파일경로)`를 추가. 기존에 이미 `components/developer/**`
    26개 파일에 적용돼 있던 것과 동일한 수동 마킹 컨벤션(AGENTS.md "Component ID 작업
    원칙")을 그대로 따랐고, Turbopack 환경에서 별도 `babel.config.js`(babel 플러그인 자동
    주입 방식)를 새로 도입하는 대신 이미 검증된 기존 방식을 재사용해 빌드 도구 변경 리스크를
    피했다. 각 섹션의 레이아웃·로직·Props는 한 글자도 바꾸지 않고 최상위 요소에 속성만 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors, `Section` 컴포넌트가 `data-*` 속성을 명시적으로 타입에
  선언하지 않았음에도 TypeScript의 JSX `data-*` 예외 처리로 정상 통과 확인),
  `npm run lint`(0 errors), `npm run build` 통과
- **프로덕션 빌드에서 비활성 확인**: `next build` 후 `next start`로 실제 프로덕션 서버를
  띄워 홈페이지(`curl`)의 서버 렌더링 HTML에 "편집 모드" 토글 버튼 텍스트가 전혀 포함되지
  않음을 확인(오버레이가 서버 사이드에서부터 아예 렌더링되지 않음), 페이지 자체는 200과
  함께 정상 콘텐츠를 반환함을 재확인
- **개발 모드에서 실제 동작 확인**: dev 서버에서 Playwright로 실제 브라우저 조작 —
  좌측 하단 "🎨 편집 모드" 토글 버튼이 보이고 클릭 시 "편집 모드 ON"으로 전환됨을 확인,
  Hero 섹션에 마우스를 올리면 실제로 "HeroSection · components/sections/HeroSection.tsx"
  라벨이 달린 파란 하이라이트 박스가 뜨는 것을 확인, 클릭하면 우측 하단에 편집 패널
  (텍스트 수정·텍스트 색상·배경 색상·바깥/안쪽 여백)이 정확한 componentId·파일 경로와
  함께 열리는 것을 확인. 실제 저장(텍스트/스타일 변경 후 blur)까지는 소스 파일이 실제로
  수정되는 동작이라 검증 중 의도치 않은 콘텐츠 변경을 남기지 않기 위해 패널이 여는 것까지만
  확인하고 실제 저장은 트리거하지 않음(저장 로직 자체는 기존에 이미 구현·존재하던 코드로,
  이번 변경 대상이 아님)
  - 검증에 사용한 dev/prod 서버·QA 전용 fs-fallback 계정·임시 Playwright 스크립트·`.next`
    빌드 캐시는 검증 후 전부 종료·삭제. `git status`로 의도한 17개 파일(layout.tsx + 섹션
    16개)만 변경됐고 실제 카피·콘텐츠는 전혀 바뀌지 않았음을 확인

---

## 2026-08-24 (8)

### 추가 (Added)

- **Design 체인 — 전체 단계 진행 표시줄(`DesignChainStepper`) 추가**: Design Automation
  9단계(Requirements→Storyboard→Wireframe→Prototype→Claude Design→Review→Figma→Design
  Sync→Website Build)가 각 페이지 `PageHeader` 우측에 인접 단계로만 이동 가능한 작은
  "← 이전 / 다음 →" 텍스트 링크만 갖고 있어, 중간에 잘못된 단계로 넘어갔거나 여러 단계
  전으로 되돌아가고 싶을 때 매번 그 페이지까지 한 단계씩 거슬러 올라가야 했다("최고관리자
  페이지에서 단계별로 넘어갈 때 잘못했을 때 뒤로가기 기능"을 만들어달라는 요청). 기존
  "← 이전 / 다음 →" 링크·각 페이지의 데이터 로딩/생성 로직은 전혀 건드리지 않고, 9단계
  전체를 한눈에 보여주고 어느 단계로든 즉시 이동 가능한 진행 표시줄을 각 페이지 상단에
  추가로 배치(additive)
  - `apps/cnbiz-web/components/developer/design/DesignChainStepper.tsx`(신규) —
    `usePathname()`으로 현재 위치를 파악해 9단계를 가로 브레드크럼으로 렌더링. 현재 단계는
    파란 배경으로 강조, 지나온 단계는 파란 텍스트(클릭 가능), 아직 가지 않은 단계는 회색
    텍스트(마찬가지로 클릭 가능 — 순서를 건너뛰어 먼저 확인하는 것도 막지 않음). 각 항목은
    실제 라우트로 이동하는 `Link`라 페이지 자체의 "먼저 X를 생성하세요" 빈 상태 안내가
    자연스럽게 이어짐. `DeveloperNav.tsx`의 `usePathname` 기반 active-link 패턴과 동일한
    방식으로 구현해 코드베이스 관례와 일관성 유지
  - `apps/cnbiz-web/app/developer/design/{page,storyboard,wireframe,prototype,claude,review,figma,sync,website}/page.tsx`
    9개 페이지 전부에 `<DesignChainStepper />`를 `<PageHeader>` 바로 위에 추가. 각 페이지의
    기존 `PageHeader actions`(인접 단계 링크)·데이터 fetch·생성 로직은 한 줄도 수정하지 않음

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run lint`(0 errors), `npm run build` 통과(9개 Design
  라우트 전부 정상 생성)
- 실 로그인 세션(fs-fallback 개발 계정)으로 Playwright 검증 — 9개 페이지 전부 방문해
  진행 표시줄이 정확히 9단계를 표시하고 `aria-current="step"`이 현재 라우트와 정확히
  일치하는 항목 하나에만 붙음을 확인(Requirements=1번째 ~ Website Build=9번째 순서대로
  정확히 일치). Wireframe 페이지에서 진행 표시줄의 "2. Storyboard"를 클릭해 실제로
  `/developer/design/storyboard`로 이동됨을 확인(여러 단계 건너뛰어 되돌아가는 시나리오)
  - QA 중 콘솔에 404가 재현됐으나 원인을 끝까지 추적한 결과 `apps/cnbiz-web`에 favicon
    자체가 없어(파일 확인 결과 `app/favicon.ico`·`app/icon.*` 어디에도 없음) 브라우저가
    자동으로 시도하는 `/favicon.ico` 프로브가 404를 반환하는 것이었다 — 이 요청은 Playwright의
    `page.on("response")` 네트워크 이벤트에는 잡히지 않고 브라우저 콘솔에만
    "Failed to load resource: 404" 형태로 남는 Chromium의 알려진 동작. 로그인 페이지
    최초 진입 시점(로그인 전, Design 체인 페이지 방문 이전)에 발생해 이번 변경과 무관한
    사이트 전역의 기존 결함임을 확인(요청 범위 밖이라 별도 수정하지 않음)
  - 검증에 사용한 dev 서버(포트 3913)·QA 전용 fs-fallback 계정·임시 Playwright 스크립트
    4개·`.next` 빌드 캐시는 검증 후 전부 종료·삭제

---

## 2026-08-24 (7)

### 변경 (Changed)

- **`/developer` 사이드바(`DeveloperNav`) — 평면 목록 → 업무 흐름 단계별 그룹화**: 그동안
  `/developer` 하위 27개 메뉴가 알파벳도 기능 순서도 아닌 임의 순서의 단일 평면 목록으로
  나열돼 있어("정리가 안 되어 있다"는 사용자 지적), 원하는 메뉴를 찾기가 어려웠다. 실제
  조직처럼 "부서"로 나누는 방식(예: 개발팀·기획팀·디자인팀)도 검토했으나, 이 팀은 부서별로
  나뉜 대규모 조직이 아니라 소수 인원(+AI)이 의뢰 하나를 접수부터 배포·운영까지 전 과정
  처리하는 구조라(`PROJECT_VISION.md`의 AI Team Structure 참고) 부서명은 실제와 맞지 않는
  겉치레 라벨이 될 위험이 있었다. 대신 의뢰 하나가 실제로 지나가는 업무 흐름 단계(접수→
  기획→디자인→개발/배포→운영) + 상시 도구(도구) 6개 그룹으로 재구성 — 각 그룹은 실제
  실행 순서와 일치해 "이 메뉴가 왜 여기 있는지"를 그룹명만으로 알 수 있다(사용자가 두
  대안 중 이 방식을 선택)
  - `apps/cnbiz-web/components/developer/DeveloperNav.tsx` — 기존 `NAV_LINKS`(평면 배열)를
    `NAV_GROUPS`(그룹명 + 하위 링크 배열)로 전면 교체. **접수**(의뢰 관리·AI 의뢰 관리·
    고객사 관리·주문 관리) · **기획**(Analysis·Planning·기술 견적서·기능 명세서·프로젝트
    일정·계약서·제안서) · **디자인**(Design) · **개발 / 배포**(프로젝트 관리·Workspace·
    Terminal·GitHub·Website Builder·Workflow Center·Deployment) · **운영**(Logs·Health·
    Audit Log·Metrics·Backup·Error Report) · **도구**(AI Workspace·Prompt Library·
    Marketplace·UI Explorer·Settings) 6개 그룹, 그룹당 대문자 회색 소제목(uppercase
    tracking-widest) 표시. Dashboard 링크는 그룹 밖 최상단에 고정. 기존 활성 링크 강조
    로직(`pathname === href || pathname.startsWith(href + "/")`)·RBAC 가드
    (`roleCanAccessArea` 기반 미승인 role에는 렌더링 자체를 하지 않는 defense-in-depth)는
    변경 없이 그대로 유지 — 메뉴 27개 항목의 href·label·이동 대상은 단 하나도 바뀌지 않고
    그룹 구조만 추가됨(라우트·페이지 자체는 무수정)
  - `apps/cnbiz-web/app/developer/layout.tsx` — 좁은 폭(`lg:w-56`) 사이드바 + 본문 2단
    레이아웃으로 변경(`flex flex-col lg:flex-row`). 모바일(390px)에서는 세로 스택 + 하단
    구분선(`border-b lg:border-b-0 lg:border-r`)으로 자연스럽게 접히도록 함(별도 반응형
    분기 코드 없이 Tailwind 클래스만으로 처리)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run build` 통과
- 실 로그인 세션(fs-fallback 개발 계정)으로 Playwright 검증 — 데스크탑(1440px)에서
  6개 그룹 소제목(`['접수', '기획', '디자인', '개발 / 배포', '운영', '도구']`)이 정확한
  순서로 렌더링됨을 확인, `/developer`(Dashboard 활성)·`/developer/inquiries`(AI 의뢰 관리
  활성) 간 이동 시 활성 링크 강조가 그룹 구조 안에서도 정확히 한 항목에만 적용됨을 확인,
  모바일(390px)에서 사이드바가 본문 위에 세로로 쌓이고 구분선으로 분리됨을 확인
  - QA 중 최초 1회 콘솔에 404가 관측됐으나, 동일 시나리오를 새로 재실행한 결과 재현되지
    않아 dev 서버 최초 요청 시 온디맨드 컴파일로 인한 1회성 워밍업 아티팩트로 판단(사이드바
    코드 자체의 결함 아님). 함께 관측된 `401 /api/auth/me`는 `AuthProvider`가 `/login`
    페이지에서도 세션 여부를 확인하며 발생하는 기존 알려진 동작(2026-08-24 (2)에 이미
    문서화된 "비로그인 방문자의 정상적인 401")이며, 로그인된 `/developer` 하위 페이지
    자체에서 새로 발생한 오류가 아님을 응답 상태 코드를 페이지별로 분리 추적해 확인
  - 검증에 사용한 dev 서버(포트 3912)·이전 세션에서 남아있던 prod 서버(포트 3910)·QA
    전용 fs-fallback 계정(`lib/data/users.json`)·임시 Playwright 스크립트·`.next` 빌드
    캐시는 검증 후 전부 종료·삭제

---

## 2026-08-24 (6)

### 삭제 (Removed)

- **`docs/08_PLANS/상가분양센터/`(7개 파일, 932KB) 삭제** — CNBIZ/AI Business OS와 무관한
  상업용 부동산(상가분양) 프로젝트의 UI/UX 구조도·사용자 스토리보드·"의뢰자미팅용" 문서가
  이 저장소에 잘못 커밋돼 있던 것을 저장소 전체 감사 중 재확인. 2026-07-14 클린업
  세션에서는 소유권 미확인으로 삭제를 보류했었으나(`docs/REPOSITORY_INDEX.md`의
  `Remaining TODO` 참고), 이번에 사용자 확인을 받아 삭제.

### 검증 (Verified)

- 삭제 전 파일 목록·용량을 실제로 확인(7개 파일, 932KB, `UIUX화면구조도.html/pdf`·
  `사용자화면_스토리보드.html/pdf`·`uiux-structure.html`·`user-storyboard.html`·
  `화면스토리보드_의뢰자미팅용.md`) — CNBIZ 관련 코드·문서 어디에서도 이 경로를 참조하지
  않음을 확인(고립된 문서, 삭제해도 다른 부분에 영향 없음)

---

## 2026-08-24 (5)

### 삭제 (Removed)

- **`/developer/inquiries/new`의 "임시 저장" 버튼 제거** — 클릭하면 `console.log`만 하고
  "임시 저장되었습니다"라는 성공 토스트를 띄우는 빈 껍데기였다(Draft 저장소·상태 자체가
  시스템에 없어 실제로는 아무것도 저장되지 않음, 2026-08-24 (4)에서 발견). 실제로 구현하는
  대신 제거를 선택 — 이 폼은 관리자가 짧은 문의 1건을 빠르게 입력하는 내부 도구라 "AI 분석
  시작"의 필드별 유효성 오류 안내만으로 충분하고, Draft 상태를 새로 만드는 것에 비해
  실사용 가치가 낮다고 판단(사용자 확인). `handleSaveDraft()` 함수·`loading` state의
  `"draft"` variant·버튼 JSX 전부 제거. "취소" · "AI 분석 시작" 2개 버튼만 남음.

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run build` 통과

---

## 2026-08-24 (4)

### 삭제 (Removed)

- **빈 껍데기 UI 감사 후 `/signup` 페이지 삭제** — 관리자 검토 요청으로 저장소 전체를 감사해
  `handleSubmit`이 `e.preventDefault()`만 하고 실제 회원가입 API 호출이 전혀 없는 완전히
  비어있는 폼임을 확인. 개발자·관리자 계정은 애초에 회원가입이 아니라
  `scripts/create-auth-user.cjs`로만 생성되고, 남는 대상(고객/의뢰자) 셀프 가입은 사용자
  확인 결과 필요 없다고 판단되어 페이지 자체를 제거(수정하지 않고 삭제 선택). `app/signup/`
  전체 삭제 — 다른 어떤 파일도 `/signup`을 참조하지 않음을 grep으로 확인(링크·리다이렉트·RBAC
  예외 처리 전무), 고립된 페이지라 부작용 없음.
  - 같은 감사에서 `/developer/inquiries/new`의 "임시 저장" 버튼도 `console.log`만 하고
    성공 토스트를 띄우는 동일한 빈 껍데기임을 발견(수정 대기, 이번 커밋에는 미포함)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run build` — `/signup` 라우트가 빌드 결과에서 완전히
  사라짐을 확인
- 삭제 전 `grep -rn "signup"`으로 저장소 전체에서 참조가 0건임을 확인(고립된 파일이었음)

---

## 2026-08-24 (3)

### 추가 (Added)

- **Inquiry 첨부 자료(이미지·참고 사이트·코드 파일)를 실제로 AI Analysis에 반영** — 기존에는
  `uploadedFiles`(URL 목록)가 존재 여부만 완결성 점수에 반영되고 AI에게는 "몇 건 첨부됨"이라는
  숫자만 전달됐으며(이미지 내용 자체는 전혀 분석되지 않음), 참고 사이트도 survey 텍스트에
  URL이 있다는 사실만 인지될 뿐 실제로 방문한 적이 없었고, 코드 파일은 받는 필드조차
  없었다(관리자 검토 요청으로 확인, 이번 변경 전 상태). 4개 항목을 전부 실제로 연결했다.
  1. **이미지 실제 저장** — `lib/uploads/storage.ts`(신규). `SUPABASE_URL`·
     `SUPABASE_SERVICE_ROLE_KEY`가 있으면 Supabase Storage(`inquiry-uploads` 버킷)에, 없으면
     로컬 fs(`apps/cnbiz-web/lib/data/uploads/`, machine-local)에 저장하고 `GET
     /api/uploads/[fileName]`(신규)로 서빙한다. lib/db/index.ts의 getDefaultStore()와 같은
     "설정 있으면 Supabase, 없으면 fs 폴백" 원칙이지만, 첨부파일은 Inquiry 접수를 막을
     이유가 없는 보조 기능이라 프로덕션에서도 미설정 시 예외를 던지지 않고 fs로 계속
     동작한다.
  2. **이미지 비전 분석** — `lib/ai-analysis/vision.ts`(신규). 업로드된 이미지(png/jpg/gif/webp,
     최대 2장)를 실제로 base64 인코딩해 Anthropic Messages API에 보내 로고 색상·톤·사진
     스타일을 2~3문장으로 설명받는다. 기존 `lib/ai/bridge.ts`의 `chatViaCli()`(packages/cli
     서브프로세스 경유)는 이미지 content block을 지원하지 않고, CLI 인자 프로토콜까지
     확장하는 건 이번 범위에 비해 과해서 별도 경로로 뺐다 — packages/cli의
     `providers/anthropic.ts`와 동일하게 raw fetch로 직접 호출한다(이 모노레포 어디에도
     `@anthropic-ai/sdk`가 설치돼 있지 않고 기존 provider들도 전부 raw fetch 컨벤션이라, 이
     한 기능을 위해 새 의존성을 추가하지 않았다). `ANTHROPIC_API_KEY` 미설정 또는 어떤
     단계든 실패 시 null을 반환해 AI Analysis 자체는 항상 정상 진행된다.
  3. **참고 사이트 실제 분석** — `lib/ai-analysis/referenceSite.ts`(신규). 참고 사이트 URL을
     실제로 fetch해 title·meta description·본문 발췌(최대 1500자)를 뽑아 프롬프트에 포함한다.
     스크린샷 기반 시각 분석은 하지 않는다 — 헤드리스 브라우저를 Vercel 서버리스 함수에
     넣는 건 번들 크기 관점에서 별도 인프라 작업(이 저장소는 `outputFileTracingIncludes`
     관련 번들 크기 문제를 이미 여러 번 겪은 이력이 있다)이라 이번 범위를 벗어난다고
     판단했다.
  4. **코드 파일 첨부 지원** — `lib/inquiries/types.ts`의 `InquiryInput`에 `codeSnippets?:
     { filename, content }[]` 신규 추가. `app/api/inquiries/upload/route.ts`(신규)가 확장자로
     이미지/코드/일반 파일을 구분해, 코드 파일은 바이너리로 저장하지 않고 텍스트(최대
     500KB)로 읽어 그대로 반환한다.
  - `lib/inquiries/types.ts`에 `referenceUrls?: string[]` 신규 추가(명시적 참고 사이트 URL —
    없으면 기존처럼 survey 텍스트에서 URL 패턴으로 추정하는 하위 호환 유지).
    `lib/ai-analysis/score.ts`의 "참고 사이트" 완결성 체크가 이 새 필드도 함께 확인하도록
    보강(기존엔 survey 패턴 매칭만 봐서, 관리자가 폼으로 직접 입력한 값은 인식하지 못했음).
  - `/developer/inquiries/new`(관리자 새 문의 등록 폼) — 첨부파일을 실제로
    `/api/inquiries/upload`에 업로드해 URL/코드 내용을 확보하도록 교체(기존엔 Storage
    연동이 없어 파일명만 감사 목적으로 `rawPayload`에 남기고 실제로는 버렸음, 코드
    주석에 TODO로 명시돼 있던 부분). "참고 사이트 URL" 입력 필드 신규 추가. 첨부 가능
    확장자에 코드 파일(js/ts/py 등) 추가.
  - `/developer/inquiries/[id]` — 참고 사이트·첨부 코드 파일(내용 미리보기 포함) 표시 섹션
    신규 추가(기존 첨부파일 목록 표시와 동일한 패턴).
  - `lib/auth/rbac.ts`의 `UNGATED_API_PREFIXES`에 `/api/uploads` 추가 — 비전 분석이
    서버-투-서버로 이 URL을 세션 쿠키 없이 직접 fetch해야 하고, Supabase Storage를 쓰는
    경우와 동일하게 "공개적으로 fetch 가능한 URL"이어야 하기 때문.

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run build`(정상 빌드, `/api/inquiries/upload`·
  `/api/uploads/[fileName]` 라우트 생성 확인)
- `npx vitest run`(742 tests, 신규 코드로 인한 회귀 0건) — 실패 9건은 전부 사전 존재하던
  타이밍 플레이크(`tests/ai/bridge.test.ts` 5건은 `git stash`로 이번 변경을 제거한 상태에서도
  동일하게 실패함을 확인해 무관함을 검증, 나머지 4건은 기존에 이미 문서화된
  `updatedAt`/정렬 밀리초 동시성 플레이크와 동일 패턴) — 이번 변경으로 새로 깨진 테스트 없음
- 이 실행 환경에 `ANTHROPIC_API_KEY`·`SUPABASE_URL` 등 실제 키가 전혀 없어(컨테이너
  `.env.local` 부재 확인), 비전 분석·Supabase Storage 업로드·참고 사이트 실 fetch의 "성공
  경로"는 실제 키로 검증하지 못했다 — 각 함수의 폴백 경로(키 없음 → null 반환, AI Analysis는
  정상 진행)만 로직·타입 검증으로 확인. 실제 키가 채워진 프로덕션/스테이징에서 별도 확인
  필요.

---

## 2026-08-24 (2)

### 수정 (Fixed)

- **CNBIZ Website v2 — 반응형·접근성·Lighthouse 전수 테스트에서 발견한 결함 2건 수정**
  (WBS.md 10단계 테스트 항목 완료 처리를 위해 실행). `apps/cnbiz-web`을 프로덕션 빌드해
  Playwright로 5페이지(`/`·`/about`·`/services`·`/portfolio`·`/contact`) × 3뷰포트
  (390/768/1280px) 전수 확인, Lighthouse(mobile+desktop preset)를 5페이지 전부 실행하는
  과정에서 실제 결함 2건을 발견해 수정.
  1. **모바일 메뉴가 Escape 키로 닫히지 않음**(`packages/layout-primitives/src/MobileDrawer.tsx`)
     — `role="dialog" aria-modal="true"`로 이미 모달 시맨틱은 갖췄지만 배경 클릭 또는 내부
     "닫기" 버튼으로만 닫혔고 키보드로 열려 있는 모달을 닫을 방법이 전혀 없었다(WAI-ARIA
     Dialog 패턴의 표준 기대와 불일치). `open` 상태일 때만 등록되는 `keydown` 리스너를
     `useEffect`로 추가해 Escape 시 `onClose()`를 호출하도록 수정. 이 컴포넌트는
     `apps/cnbiz-web`의 모바일 헤더 메뉴가 그대로 재사용하므로 별도 소비처 수정 없이
     해결됨.
  2. **푸터 저작권 텍스트의 색상 대비 부족**(`apps/cnbiz-web/components/layout/Footer.tsx`)
     — `text-slate-500`(`#62748e`)를 `bg-slate-900`(`#0f172b`) 배경 위에 사용해 실측 대비율
     3.74:1로 WCAG AA 본문 기준(4.5:1)에 미달(Lighthouse `color-contrast` 감사 0점으로 최초
     발견). 같은 푸터 내 다른 텍스트가 이미 쓰던 `text-slate-400`으로 통일해 기준을 충족.
     루트 레이아웃에서 전 페이지가 공유하는 푸터라 5페이지 전부에 동일하게 적용됨.

### 검증 (Verified)

- 두 수정 모두 `npm run build` 재실행 후 프로덕션 서버(`next start`)에서 Playwright로
  재현·재확인: MobileDrawer는 클릭으로 열림(`aria-expanded=true`, `role="dialog"` 요소
  visible) → Escape 입력 → 닫힘(`aria-expanded=false`, dialog 언마운트) 확인. Footer는
  수정 전 Lighthouse `color-contrast` 감사 점수 0 → 수정 후 1로 전환, Accessibility
  카테고리 점수 96→100 상승 확인(홈 페이지 기준)
- **반응형**: 5페이지×3뷰포트(390/768/1280) 전부 `document.documentElement.scrollWidth`가
  `clientWidth`를 초과하는 가로 스크롤 없음(0건), 페이지 로드 콘솔 에러도 예상된
  `/api/auth/me` 401(아래 참고) 외에는 없음을 확인
- **Lighthouse**(mobile preset, `--only-categories=performance,accessibility,best-practices,seo`):
  수정 후 5페이지 — Performance 98~100 · Accessibility 100(전부) · Best Practices 96(전부)
  · SEO 100(전부). 홈 페이지 desktop preset도 별도 확인(Performance 100 · 나머지 동일)
- `npx tsc --noEmit`(0 errors)
- 검증에 사용한 프로덕션 빌드(`.next`)·Playwright/Lighthouse 임시 스크립트·서버 프로세스는
  전부 종료·삭제

### 발견했으나 이번 범위에서 수정하지 않음 (보고만)

- **Best Practices 96/100로 고정되는 원인**: 공개 마케팅 페이지(`/`·`/about`·`/services`·
  `/portfolio`·`/contact`) 전부가 루트 레이아웃에서 `AuthProvider`로 감싸여 있어, 로그인하지
  않은 일반 방문자의 모든 페이지 로드마다 `GET /api/auth/me`가 401로 실패하고 콘솔 에러로
  기록된다(Lighthouse `errors-in-console` 감사 0점의 원인). 동작상 문제는 없으나(세션 없음을
  정상적으로 감지) 원래 `/developer`·`/projects`(Development OS 전용) 보호를 위해 도입된
  `AuthProvider`/`WorkspaceStoreProvider`가 공개 마케팅 사이트의 루트 레이아웃까지 감싸고
  있는 것이 근본 원인으로 보인다. 마케팅 페이지에서 이 두 Provider를 걷어내는 것은 이번
  "테스트" 범위를 벗어난 구조 변경이라 별도 승인 후 진행 필요.

---

## 2026-08-24

### 추가 (Added)

- **CNBIZ Website v2 — SEO 보강(OG 이미지·canonical·metadataBase·Organization JSON-LD) 이식**:
  v1(`app/`, 레거시)에는 2026-07-01에 이미 구현되어 있었지만 모노레포 전환(v2, `apps/cnbiz-web`)
  과정에서 옮겨지지 않았던 4개 항목을 v1 구현을 참고해 이식. 기본 메타 title·description·
  sitemap.xml·robots.txt는 v2에 이미 있었음(변경 없음).
  - `apps/cnbiz-web/lib/site-config.ts`(신규) — `SITE_URL`·`SITE_NAME`·`SITE_TITLE`·
    `SITE_DESCRIPTION`·`OG_DEFAULTS` 공통 상수. v1은 도메인 미확정 상태의 임시값
    (`cnbiz.co.kr`)을 썼으나, v2는 이미 확정·배포된 실제 프로덕션 도메인
    `https://cnbiz.kr`(WBS.md 배포 섹션 기준)을 사용하도록 수정해 이식
  - `apps/cnbiz-web/app/opengraph-image.tsx`(신규) — `next/og` 기반 동적 OG 이미지.
    하드코딩된 색상 대신 `@cnbiz/design-system`의 `colors` 토큰(secondary·primaryLight)을
    사용하도록 v1보다 개선(마침 두 값이 우연히 v1의 하드코딩 값과 동일해 결과물은 동일)
  - `apps/cnbiz-web/app/layout.tsx` — `metadataBase`·`alternates.canonical`·`openGraph`·
    `twitter`·`robots`·Organization JSON-LD(`<script type="application/ld+json">`) 추가
  - `apps/cnbiz-web/app/{about,services,portfolio,contact}/page.tsx` — 페이지별
    `alternates.canonical`·`openGraph`(title/description/url) 추가. 홈(`/`)은 별도
    metadata export가 없어 루트 레이아웃 값을 그대로 상속(v1과 동일한 패턴)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors), `npm run build`(정상 빌드, `/opengraph-image` 정적 라우트
  생성 확인)
- `next start`로 로컬 프로덕션 서버를 띄워 실제 HTML 응답을 curl로 직접 확인 — 홈에
  `<title>`·`<link rel="canonical" href="https://cnbiz.kr"/>`·`og:title`·`og:description`·
  `og:url`·`og:site_name`·`og:locale`·`og:image`(1200×630)·`og:type` 전부 정상 렌더링,
  `/about`의 canonical·og:url이 `/about` 기준으로 정확히 달라짐을 확인, Organization
  JSON-LD 스크립트가 실제 값(name/url/description)으로 채워져 렌더링됨을 확인,
  `/opengraph-image` 요청이 200과 함께 `image/png`를 반환함을 확인
- 검증에 사용한 로컬 프로덕션 서버·빌드 산출물(`apps/cnbiz-web/.next`)은 검증 후 종료·삭제
- 이 작업과 무관하게 `npm install` 과정에서 발생한 `package-lock.json` 변경(154줄 삭제)과
  `packages/cli/bin/ai.js`의 파일 모드 변경은 범위 밖으로 판단해 커밋 전 원복
- WBS.md v2 SEO 섹션·남은 작업 목록 갱신(3개 항목 ✅ 완료로 전환)

---

## 2026-08-09 (3)

### 수정 (Fixed)

- **프로덕션(Vercel)에서 AI 분석·Design 체인이 배포 이후에도 계속 시뮬레이션 폴백이던 진짜
  이유 — `chatViaCli()`가 읽기 전용 번들 경로를 CLI의 작업 디렉터리로 넘기던 문제 수정**
  (`apps/cnbiz-web/lib/ai/bridge.ts`). 앞선 두 차례 수정(PowerShell 인자 버그, max_tokens/
  timeout 상향)을 프로덕션에 배포하고 `ANTHROPIC_API_KEY`를 Vercel Production 환경변수로
  추가한 뒤에도 실제 고객 의뢰 재분석이 여전히 시뮬레이션으로 떨어져, 임시 진단용 콘솔 로그를
  담은 빌드를 한 차례 배포해 실제 Vercel Runtime Logs로 원인을 특정했다.
  - **실제 오류**: `Error: ENOENT: no such file or directory, mkdir
    '/var/task/apps/cnbiz-web/.runtime'` — `runAiCli()`가 CLI 서브프로세스의 `cwd`를
    `process.cwd()`(Next.js 서버 프로세스 기준, Vercel Lambda에서는 읽기 전용 배포 번들 경로
    `/var/task/...`)로 넘기고 있었는데, `packages/cli`의 `chat` 명령이 호출 이력을
    `<cwd>/.runtime/tasks.json`에 기록하려다 그 디렉터리를 만들지 못해 즉시 uncaught
    exception으로 죽고 있었다. CLI 프로세스 자체가 시작하자마자 죽으므로 stdout이 비어
    `JSON.parse`가 실패하고, `chatViaCli()`는 이를 "CLI 응답을 해석할 수 없음"으로만 처리해
    호출자(`generateAnalysis()` 등)는 조용히 결정론적 기본값으로 폴백했다.
  - **왜 지금까지 드러나지 않았나**: 이 코드 경로는 provider가 실제로 구성돼 있을 때만
    실행된다. `ANTHROPIC_API_KEY`가 프로덕션에 한 번도 설정된 적이 없었으므로, 그 전까지는
    CLI가 provider 미설정으로 매번 그보다 훨씬 이전 단계에서 즉시 시뮬레이션 응답을 반환해
    이 `mkdir` 자체를 탄 적이 없었다 — 즉 이번에 처음으로 키를 넣었기 때문에 처음으로
    드러난, 원래부터 있었던 잠재적 결함이다.
  - **왜 로컬에서는 재현되지 않았나**: 로컬 dev 서버의 `process.cwd()`(`D:\ai-web-master\
    apps\cnbiz-web`)는 일반 쓰기 가능한 디렉터리라 `.runtime` 생성이 아무 문제 없이
    성공했다 — Windows·Linux 차이가 아니라 "쓰기 가능한 로컬 디스크 vs 읽기 전용 배포
    번들"의 차이였다.
  - **이미 알려진 문제였다**: `lib/paths/repoRoot.ts`의 `resolveCliWorkingDir()`(os.tmpdir()
    기반)가 정확히 이 문제를 해결하기 위해 이미 존재했다 — 2026-08-05에 Website Builder에서
    동일한 원인(`ENOENT ... mkdir '/var/task/apps/cnbiz-web/agents'`)으로 이미 한 번 겪고
    고친 자리다. `app/api/design/website/route.ts`·`app/api/websites/route.ts`·
    `lib/aiJobs/executor.ts`는 이미 이 헬퍼를 쓰고 있었는데, `lib/ai/bridge.ts`만 여기 연결돼
    있지 않았다. `runAiCli()`의 `cwd` 기본값을 `process.cwd()` → `resolveCliWorkingDir()`로
    교체.

### 검증 (Verified)

- 진단용 콘솔 로그(cliEntry/cwd/실행 결과/JSON 파싱 실패 상세)를 임시로 추가해 프로덕션에
  배포 → `POST https://www.cnbiz.kr/api/inquiries`로 테스트 의뢰 1건을 실제로 생성해 재현 →
  Vercel Runtime Logs(`vercel logs`)에서 위 ENOENT 스택트레이스를 직접 확인 → 원인 특정 후
  진단 로그 제거, `resolveCliWorkingDir()` 연결 → 재배포.
- 수정 후 동일한 방식으로 테스트 의뢰를 다시 생성 → Runtime Logs에 오류 없이 `info` 레벨의
  정상 응답만 기록됨을 확인(수정 전 재현 때와 동일한 요청 경로에서 더 이상 uncaught
  exception이 발생하지 않음).
- `npx tsc --noEmit`(0 errors).
- **진단에 사용한 테스트 의뢰 2건("Diag Test Co", "Diag Test Co 2")이 실제 프로덕션
  Supabase에 생성된 채 남아 있음** — Vercel의 "Sensitive" 환경변수는 CLI로 값을 다시 읽을 수
  없어(`vercel env pull`이 실제 값 대신 `[SENSITIVE]` placeholder만 반환) Supabase REST
  API로 직접 조회·삭제하지 못했다. `/developer/inquiries`에서 관리자가 직접 삭제 필요.

---

## 2026-08-09 (2)

### 수정 (Fixed)

- **Design 체인(Storyboard/Wireframe/Prototype/Claude Design)이 여전히 시뮬레이션 폴백에
  걸리던 나머지 원인 2건 수정** — 앞선 PowerShell 인자 버그 수정 이후에도, Design 체인을
  실제 로그인 세션으로 5단계 전부(Requirements→Storyboard→Wireframe→Prototype→Claude Design)
  직접 실행해 검증하는 과정에서 별도의 두 가지 문제를 추가로 발견해 수정했다.
  1. **`packages/cli/src/providers/anthropic.ts`** — `max_tokens` 기본값 8192(2026-08-07에
     4096→8192로 상향된 값)도 `lib/design/wireframe-generator.ts`(데스크탑/태블릿/모바일
     3개 breakpoint × 화면별 섹션·컴포넌트 목록)에는 부족해, 응답이 정확히 8192 토큰에서
     JSON 중간에 잘려 파싱 실패 → 시뮬레이션 폴백으로 이어짐을 실측으로 확인
     (`usage.outputTokens: 8192`, 내용이 문자열 중간에서 끊김). 16000으로 재상향.
  2. **`packages/cli/src/providers/provider.ts`** — 요청 타임아웃 기본값 45000ms(2026-07-14에
     15000→45000으로 상향된 값)도 Wireframe처럼 큰 스키마에는 부족해 3회 재시도(각 45초)를
     전부 타임아웃으로 소진(`anthropic request timed out after 45000ms`, 총 약 2.3분)한 뒤
     폴백함을 확인. 120000ms로 재상향.
  - 두 상수 모두 이미 한 차례씩 상향된 이력이 있는 값이며, 이번에도 "작은 호출자에는 영향 없고
    (스스로 한계 훨씬 아래에서 끝남) 큰 스키마 호출자에만 실질적인 여유를 준다"는 동일한
    근거로 재상향했다.

### 검증 (Verified)

- 검증 전용 임시 계정(`developer` role)으로 로그인해 Design 체인 5단계를 실제로 순서대로
  실행: Requirements(Design Plan, 3회 반복 확인) → Storyboard → Wireframe(4회 시도 끝에 원인
  규명·수정) → Prototype → Claude Design. **5단계 전부 `simulated:false`, 실제 Anthropic
  응답(입력 내용에 맞는 영어/한국어 콘텐츠, 매번 다른 문구) 확인.**
  - Wireframe은 원인 규명 과정에서 `lib/ai/bridge.ts`에 임시 디버그 로그(`usage`·응답 끝부분
    출력)를 추가해 정확한 실패 지점(토큰 상한/타임아웃)을 특정한 뒤 제거했다(최종 커밋에는
    포함되지 않음).
  - `npx tsc --noEmit`(루트·`apps/cnbiz-web` 양쪽 0 errors), `npx vitest run
    tests/ai-platform-cli`(루트, 8 files/50 tests 통과), `npx vitest run tests/design`
    (`apps/cnbiz-web`, 31 files/258 tests 통과) — 두 상수 변경으로 인한 회귀 없음 확인.
  - 검증에 사용한 임시 계정(`designverify+*@example.com`)·dev 서버·테스트 산출물(`os.tmpdir()`
    기준 로컬 데이터, 전부 git 미추적)은 검증 후 전부 삭제·종료했다.

---

## 2026-08-09

### 수정 (Fixed)

- **`ANTHROPIC_API_KEY`를 정상 설정해도 AI 분석이 항상 시뮬레이션 폴백으로 떨어지던 문제 수정**
  (`apps/cnbiz-web/lib/ai/bridge.ts`) — `chatViaCli()`가 `lib/commandEngine/engine.ts`의
  `execute()`(명령을 통짜 문자열로 받아 Windows에서 PowerShell `-Command`로 재해석)를 통해
  `packages/cli`를 shell-out하고 있었는데, 인자를 `` `"${t}"` ``로만 감싸 넘기고 있었다. AI
  Analysis 프롬프트(`buildAnalysisPrompt`)처럼 JSON 스키마 예시(큰따옴표가 여러 번 반복)를 담은
  메시지를 넘기면, PowerShell이 `-Command` 문자열을 1차 파싱한 뒤 그 결과를 다시 네이티브
  프로세스(node) 호출용 커맨드라인으로 재구성하는 2차 단계에서 인자 하나가 둘로 쪼개져
  (`error: too many arguments for 'chat'. Expected 1 argument but got 2.`) CLI가 항상 실패하고,
  `generateAnalysis()`가 조용히 결정론적 기본값으로 폴백하고 있었다 — API 키는 처음부터 정상이었고
  (CLI를 직접 실행하면 실제 Anthropic 응답이 정상 반환됨을 확인), 문제는 순수하게 셸 인자 재구성
  단계였다. 자체 따옴표 이스케이프로는 막을 수 없는 PowerShell 자체의 네이티브 인자 재구성 버그라
  판단해, `execute()`(셸 문자열 경유)를 쓰지 않고 `node`를 argv 배열로 직접 `spawn()`하도록 변경 —
  중간 셸 문자열 계층 자체를 없애 플랫폼 무관하게 안전하다.

### 검증 (Verified)

- 수정 전: `POST /api/inquiries`(치과·레스토랑 업종, 실제 AI Analysis 트리거)를 실제 dev
  서버로 반복 호출 → 매번 `analysis.summary`에 "AI 분석 엔진이 상세 판단을 내리지 못해
  기본값으로 대체된 요약입니다" 고정 문구, `confidence:0.3` 고정값 확인(재현 3회)
- `lib/ai/bridge.ts`에 임시 디버그 로그를 추가해 원인을 `error: too many arguments for
  'chat'. Expected 1 argument but got 2.`로 특정, 실제 프롬프트를 그대로 재현한 별도 스크립트로
  PowerShell `-Command` 경유 방식에서만 재현되고 `spawn(process.execPath, argv)` 직접 호출에서는
  재현되지 않음을 확인(디버그 로그는 검증 후 제거)
- 수정 후: 동일한 `POST /api/inquiries` 호출 → `simulated:false`, 실제 Anthropic 응답 기반의
  `summary`·`confidence`(0.6)·`recommendedPages`(입력 내용에 맞춰 동적으로 달라짐, 예: "Menu")
  확인. `npx tsc --noEmit`(0 errors, 이 과정에서 발견된 손상된 `.next/dev/types/routes.d.ts`
  — 이전 세션 강제 종료로 인한 빌드 캐시 손상, 2026-07-14 (2)와 동일한 기존 현상 — 는 `.next`
  삭제로 재생성해 해소, 소스 변경 아님), `npx eslint lib/ai/bridge.ts`(0 errors) 통과
- **미해결로 남긴 동일 계열 이슈**: `lib/marketplace/registry.ts`의 `runMarketplaceCli()`도
  동일한 `` `"${t}"` `` 셸 문자열 패턴을 쓰지만, marketplace 인자(패키지 이름 등)는 이미
  `validateManifest()`가 안전한 문자 집합(`/^[a-z0-9][a-z0-9-_]*$/i`)으로 제한하고 있어 실사용
  경로에서 재현 가능성이 낮다고 판단해 이번 범위에서 수정하지 않음(요청 범위 밖).

---

## 2026-08-07

### 추가 (Added)

- **DesignDocument → React Generator → Website Builder 연결** — Design 체인(Storyboard→Wireframe→
  Prototype→Claude Design→Review)의 산출물이 실제 생성 코드에 반영되도록 배선했다. 이전에는
  동일 `siteType`에 대해 Design 체인을 거친 빌드와 거치지 않은 빌드의 `.tsx` 26개가 **바이트
  단위로 동일**했다(2026-08-07 검증 기록 참고) — 디자인이 코드에 전혀 도달하지 못했다.
  - **React Generator 자체는 이미 구현되어 있었다**(`packages/cli/src/generators/react/`, 7개
    파일, 커밋 `7d78a2d`, 테스트 21개 통과). 문제는 **호출하는 코드가 한 곳도 없었다**는 것이다.
    따라서 이번 작업은 신규 생성기 구현이 아니라 배선이다.
  - `packages/cli/src/website/design-pages.ts`(신규) — 순수 생성기가 의도적으로 배제한 "파일 쓰기"
    절반. `generateReactComponentTree()` 결과를 스캐폴딩된 프로젝트에 기록한다. **페이지 파일만**
    쓰고 layout·components·styles·config·SEO·API 라우트는 건드리지 않는다 — DesignDocument가
    3개 페이지만 기술해도 나머지 사이트가 계속 빌드되어야 하기 때문이다. `parseDesignDocument()`는
    `@cnbiz/design-system`의 validator를 쓰지 않고 직접 구조 검사한다(그 패키지는 TS 소스를
    배포하므로 런타임 import는 `rootDir` 밖 파일을 빌드·서버리스 번들로 끌어들인다).
  - `ai website create --design-document <path>`(신규 플래그) — 읽기/파싱/스키마 중 어디서
    실패하든 즉시 종료한다. 조용히 무시하고 템플릿으로 진행하면 "디자인을 반영했다"고 믿게 만드는
    잘못된 성공이 되기 때문이다.
  - `POST /api/design/website` — `buildWebsiteBuildHybridSource()`가 **이미 만들어 두고 버리던**
    `document`를 임시 파일로 CLI에 전달한다(라우트가 `inputs`만 쓰고 있었다). 응답에
    `designPageCount`를 추가해 0이면 템플릿 그대로임을 호출자가 알 수 있게 했다.
  - 테스트 15개 신규(`tests/website/design-pages.test.ts`).

- **`AI_DEFAULT_PROVIDER` 환경변수 — 배포 환경에서 기본 AI Provider를 고정할 수 있게 함**
  (`packages/cli/src/providers/manager.ts`). 기존에는 기본 provider가
  `.runtime/config/providers.json`의 `default` 필드로만 정해졌는데, 서버리스(Vercel)에서 이
  파일은 요청마다 새로 만들어지는 임시 디렉터리(`resolveCliWorkingDir()` → `os.tmpdir()`)에
  생성되므로 `ai provider set-default`로 바꿔도 다음 요청에서 사라지고 하드코딩된
  `"anthropic"`으로 되돌아갔다. 즉 **배포 환경에서 기본 provider를 바꿀 방법이 아예 없었다**
  (생성기들은 `chatViaCli`에 `provider`를 넘기지 않고 전부 기본값에 맡긴다). 우선순위는
  `AI_DEFAULT_PROVIDER` > 설정 파일의 `default` > `"anthropic"`이며, env는 읽기 시점의
  우선순위일 뿐 디스크의 설정을 덮어쓰지 않는다.
  - 알 수 없는 provider 이름은 파이프라인 전체를 죽이지 않도록 무시하되 **stderr에 경고**를
    남긴다 — 조용한 폴백이야말로 이번에 문제를 어렵게 만든 실패 방식이기 때문이다. stdout이
    아닌 stderr인 이유는 호출자(`lib/ai/bridge.ts`)가 stdout을 JSON으로 파싱하기 때문이다.
  - `setDefaultProvider()`는 env가 설정된 상태에서 호출되면 파일 쓰기는 수행하되 "그 값이
    실제로는 적용되지 않는다"고 경고한다.
  - 테스트 8개 신규(`tests/ai-platform-cli/default-provider-env.test.ts`).
- **`apps/cnbiz-web/.env.example`에 AI Provider 설정 항목 문서화** — 그동안 AI 관련 키가
  `.env.example`에 **한 줄도 없었다**. 프로덕션에 키가 누락된 원인 중 하나로 보여
  `AI_DEFAULT_PROVIDER`·`ANTHROPIC_API_KEY`·`OPENAI_API_KEY`·`GEMINI_API_KEY`·
  `OPENROUTER_API_KEY`·`OLLAMA_HOST`를 설명과 함께 추가했다. 특히 "설정하지 않아도 시스템은
  동작하지만 모든 산출물이 결정론적 기본값이 된다"는 점을 명시했다 — 값이 비어 있는 것과
  잘못 설정된 것이 겉으로 구분되지 않기 때문이다.

### 수정 (Fixed)

- **`Security Analysis` CI가 `main`에서 상시 실패하던 오탐**(`.github/workflows/security.yml`) —
  시크릿 스캔이 접두사 4글자만 문자열 검색해서(`AKIA|AIza|ghp_|xoxb-`), 토큰 설정 방법을
  설명하는 문서 본문의 **자리표시자**까지 시크릿으로 판정했다. 실제로 걸린 것은
  `PHASE3_REPORT.md:275`의 "Classic PAT(`ghp_...`, `repo` scope)로 교체하는 것도 대안"이라는
  한국어 산문 한 줄이며, 값은 말 그대로 점 세 개다. 2026-07-25 커밋 `55a9733` 이후 모든 실행이
  실패했고, 상시 빨간 보안 체크는 결국 아무도 보지 않게 만든다.
  각 접두사에 **실제 자격증명이 반드시 갖는 본체 길이**를 요구하도록 좁혔다
  (`AKIA[0-9A-Z]{16}`·`AIza[0-9A-Za-z_-]{35}`·`ghp_[0-9A-Za-z]{36}`·
  `xoxb-[0-9]{10,}-[0-9A-Za-z]{20,}`). 진짜 자격증명은 항상 본체가 있고 자리표시자는 없으므로
  탐지력 손실이 없다.
  - 개인키 헤더는 오히려 **탐지 범위가 넓어졌다** — 기존 패턴은 PKCS#8 헤더 literal 하나뿐이라
    RSA·OPENSSH 변형 헤더를 **놓치고 있었다**(실측: 기존 0건 → 신규 2건 탐지). 헤더 중간의 키
    종류를 `[A-Z ]*`로 받도록 교체했다. SSH·RSA 개인키가 커밋돼도 지금까지는 통과했다는 뜻이다.
  - 검증: 실제 저장소 전수 스캔에서 매칭 0건(오탐 해소), 실제 형식과 동일한 길이의 가짜
    자격증명 7종은 7건 전부 탐지, 문서에 흔한 자리표시자 4종은 0건 탐지.
  - **이 CHANGELOG 자체가 한 번 걸렸다** — 위 설명에 개인키 헤더 literal을 그대로 적었더니 새
    패턴에 매칭됐다(CI 1회 실패). 토큰 접두사와 달리 개인키 헤더는 "본체 길이"로 걸러낼 수 있는
    구조가 아니므로, 정규식을 더 느슨하게 하는 대신 **문서에서 그 literal을 쓰지 않는 것**으로
    해결했다. 스캔 대상에서 문서를 제외하는 선택은 하지 않았다 — 그 경로로 실제 키가 새면
    막을 방법이 없어진다.

- **React Generator가 만든 페이지가 Next.js에서 빌드조차 되지 않던 결함 2건** — 생성기가 배선된
  적이 없어 산출물을 실제로 빌드해 본 적도 없었기 때문에 드러나지 않았다. 배선 과정에서 발견해
  함께 고쳤다.
  1. **`form`이 정의되지 않은 함수를 참조**(`componentTree.ts`·`tsx.ts`·`types.ts`) —
     `renderForm()`이 항상 `onSubmit={handleSubmit_<id>}`를 렌더링하는데, `buildEvents()`는
     `onClick`/`hover`/`focus`에 대해서만 stub을 만들어 `handleSubmit_*`은 **어디에도 선언되지
     않았다.** 폼이 있는 페이지는 타입 체크에서 즉시 실패한다. `ReactEventHandlers.onSubmit`을
     추가하고, `form` 컴포넌트에 EventsContract가 없어도 submit stub을 보장하도록 수정.
  2. **이벤트 핸들러를 붙이면서 `"use client"`를 생성하지 않음**(`tsx.ts`) — App Router에서
     서버 컴포넌트에 DOM 이벤트 핸들러를 바인딩하면 빌드가 실패한다. 핸들러가 있는 페이지에만
     지시어를 붙이도록 했고, Next.js는 `"use client"` 모듈의 `metadata` export를 거부하므로
     그 경우 `metadata`를 생략한다(둘은 상호 배타적이다). 인터랙션이 없는 페이지는 그대로
     Server Component + `metadata`를 유지한다.

- **프로덕션에서 AI 기능이 항상 기본값만 내놓던 문제 — `outputFileTracingIncludes` 누락**
  (`apps/cnbiz-web/next.config.ts`). CLI를 spawn하는 라우트는 15개인데 트레이싱 include에는
  3개(`/api/ai-jobs/**`·`/api/websites`·`/api/external/inquiries`)만 등록되어 있었다.
  나머지 12개는 `lib/paths/repoRoot.ts`가 만드는 경로 덕분에 `packages/cli/dist/index.js`
  **엔트리 파일 1개만** 번들되고, 그것이 런타임에 require하는 형제 모듈 470개와 CLI 자체
  node_modules 69개가 빠져 있었다 — 즉 엔트리는 찾지만 실행하면 첫 `require()`에서 죽는 상태였다.
  `chatViaCli()`는 throw하지 않고 `{success:false}`를 반환하므로 500이 아니라 **조용히 결정론적
  기본값으로 폴백**했고, `packages/cli/dist`가 디스크에 그대로 있는 로컬에서는 재현되지 않아
  드러나지 않았다. 영향 범위: 의뢰 접수의 AI 분석(`/api/inquiries`,
  `/api/inquiries/[id]/analyze`), Design 체인 5종(`requirements`·`storyboard`·`wireframe`·
  `prototype`·`claude`), Design→Website Build(`/api/design/website`), 기획 산출물 4종
  (`estimates`·`specifications`·`timeline`·`proposals`·`contracts`).
  CLI를 쓰지 않는 라우트(`design/review`·`design/approval`·`design/figma`·`design/sync`·
  `agents/run`·`customer/orders`·`health/run` — 이들은 `incrementMetric`만 import할 뿐
  `packages/cli`를 spawn하지 않는다)는 번들 크기를 위해 의도적으로 제외했다.
  `chatViaCli` 외에 `lib/ai/bridge.ts`의 `listProvidersViaCli`·`listUsageViaCli`,
  `lib/marketplace/registry.ts`의 shell-out도 같은 CLI를 실행하므로 `/api/ai/**`·
  `/api/metrics`·`/api/marketplace/**`도 함께 포함했다. 특히 `/api/metrics`가 빠져 있으면
  Provider Usage 패널이 아무것도 집계하지 못해 "AI 호출이 한 번도 없었다"처럼 보이는데,
  이는 원인 진단을 정반대로 오도할 수 있는 표시였다.

### 검증 (Verified)

- 실제 프로덕션 빌드(`npm run build`) 후 `.next/server/app/api/**/route.js.nft.json`을 **전수 파싱**해
  대조: `packages/cli`를 참조하는 라우트 48개 중 수정 전 정상 번들은 3개뿐이었고, 수정 후
  **39개**가 정상(471개 파일 + 런타임 deps 69개)이 되었다. 나머지 9개
  (`agents/run`·`customer/orders`·`health/run`·`design/{approval,review,figma/export,figma/import,
  sync,sync/rollback}`)는 CLI를 spawn하지 않음을 import 단위로 확인하고 1개로 유지했다.
- **함수 크기 실측** — 트레이스 파일 목록의 실제 바이트를 합산한 결과 CLI 포함 라우트는 라우트당
  **5.5MB**(Vercel 제한 250MB의 2.2%). 저장소 최대 함수는 이번 변경과 무관한
  `/api/dev-inspector/*`의 22.4MB(8.9%). 파일 수는 565→1,360개로 늘지만 용량 증가는 약 3.5MB에
  그쳐 제한에 여유가 크다.
- `npx tsc --noEmit` 0 errors, `npm run lint` 통과.
- `npm test` **4 failed / 738 passed**. 동일 커맨드를 `git stash`로 이 변경을 제거한 상태에서도
  실행해 **4 failed / 738 passed로 완전히 동일**함을 확인 — `tests/requests/registry.test.ts`·
  `tests/inquiries/registry.test.ts`의 `updatedAt` 비교가 같은 밀리초에 실행되면 깨지는 기존
  타이밍 플레이크로, 이번 변경과 무관하다(머신 속도에 따라 CI에서는 통과함).
- 프로덕션 사이트(`www.cnbiz.kr`)에서의 실증상 확인은 하지 못했다 — 이 실행 환경의 네트워크
  정책이 기본 차단(allowlist)이라 `cnbiz.kr`·`*.vercel.app`은 물론 google.com·naver.com도
  CONNECT 단계에서 403으로 막힌다(허용: npm registry·GitHub API·Anthropic API).

- **`.gitignore`의 `/.runtime/`이 워크스페이스 하위 경로를 거르지 못하던 문제** — 루트 앵커(`/`)
  패턴이라 `apps/cnbiz-web/.runtime/`은 매칭되지 않았다. 그런데 `lib/ai/bridge.ts`·
  `lib/aiJobs/executor.ts`가 CLI를 `cwd = apps/cnbiz-web`으로 shell-out하므로, AI 호출이
  한 번이라도 일어나면 `apps/cnbiz-web/.runtime/tasks.json`이 생성되어 매번 untracked
  노이즈로 남았다(이번 모니터링 세션에서 실제로 재현). `**/.runtime/`로 교체하되, 이미
  추적 중인 `**/.runtime/config/`(env-var 참조만 담은 provider 설정, 비밀값 아님)는
  부정 패턴으로 예외 처리. `git check-ignore`로 캐시는 무시되고 config는 유지됨을 확인.
  2026-07-14 (2)의 `tsconfig.json`·`eslint.config.mjs` 비재귀 ignore 패턴 버그와 동일 계열.

### 검증 (Verified)

- **로컬 실행 모니터링 — 고객 의뢰 파이프라인 전 구간 재확인**. 프로덕션(`www.cnbiz.kr`)은 이
  실행 환경의 네트워크 정책이 차단해(프록시 게이트웨이 CONNECT 403) 접근할 수 없어, 동일 코드를
  로컬에서 기동해 검증했다.
  - `/developer` 30개 화면 전부 200, 서버 에러 0건. 공개 화면(`/`·`/about`·`/services`·
    `/portfolio`·`/contact`·`/projects`) 200, `/customer` → `/customer/dashboard` 정상 리다이렉트.
    `/request`의 `cnbiz.ai.kr` 308은 `next.config.ts`에 명시된 의도된 동작(결함 아님).
  - 의뢰 접수 → AI Analysis → Client → WebsiteOrder → AiJob → Website Builder →
    Project Workspace 자동 등록까지 실제 실행. 산출물을 `npm install` → `npm run build`
    (18 routes, TS 에러 0) → `next start`로 기동해 전 라우트 200 확인.
  - 배포 파이프라인은 `VERCEL_TOKEN` 부재로 `NotConfigured` 처리 — 가짜 URL을 만들지 않고
    사유를 Website 레코드·Audit Log·`/api/errors`에 정확히 남기는 의도된 동작 확인.
    GitHub/Vercel 실제 연동은 이 환경에서 미검증.
  - **Design 체인 전 단계 정상 동작 확인** — Design Plan → Storyboard → Wireframe → Prototype →
    Claude Design → Review → Approval(approved) → Design Sync(version 1, 충돌 0) →
    Figma Export(pages 4/components 5/tokens 9) → Design→Website Build(Success) 전부 성공.
  - **다만 Design 산출물이 생성 코드에 전혀 반영되지 않음을 파일 단위로 확인** — 동일
    `siteType`(dental)에 대해 Design 체인을 거친 빌드와 거치지 않은 빌드를 비교한 결과
    `.tsx` 26개 전부 바이트 단위로 동일하고, `styles/tokens.ts`도 주석의 프로젝트명 한 줄만
    다르며 색상값은 동일했다. `generateReactComponentTree`는 저장소에 존재하지 않고,
    `lib/design/website-build-adapter.ts`는 Design Plan의 자유 텍스트 3개만 CLI 인자로 옮긴다.
    즉 `DesignDocument → React Generator → React Source Code` 구간은 미구현이며, Website
    Builder는 고정 템플릿으로 생성한다.
  - **관측성 결함 4건 발견(이번 범위에서 수정하지 않음)** — ① `lib/aiJobs/worker.ts`가 실패 시
    `updateAiJobStatus(jobId, "Failed", {})`로 빈 patch를 넘겨 `AiJobStatusPatch.error`가
    있음에도 실패 사유가 레코드에 남지 않는다. ② `lib/aiJobs/registry.ts`의
    `finishedAt/startedAt`이 `??`로 보존되어 재실행 시 이전 시도의 시각이 그대로 남아 소요시간
    계측이 불가능하다. ③ 성공한 Job도 `progress`가 0, `result`가 null로 고정된다.
    ④ `incrementMetric("websiteGenerationCount")`가 `app/api/websites/route.ts`(수동 경로)에만
    있고 AiJob worker 경로에는 없어 대시보드 지표가 실제 생성량을 반영하지 못한다.
  - 검증에 사용한 dev 서버·임시 계정·생성 산출물·로컬 데이터는 전부 종료·삭제했다.

---

## 2026-08-03

### 추가 (Added)

- **의뢰 승인 → Project Workspace 자동 생성**(`apps/cnbiz-web`) — AiJob(Website Builder) 생성이
  성공하면 `lib/aiJobs/worker.ts`의 신규 `triggerWorkspaceProvisioning()`이 그 산출물(`outDir`)을
  Development OS의 Project Manager(`lib/projects`)·Workspace Manager(`lib/workspaces`)에
  자동 등록한다(WebsiteOrder당 최초 1회). 새 Domain/Registry를 만들지 않고
  `app/api/projects/import/route.ts`가 이미 쓰던 `createWorkspace()` + `createProject()` 조합을
  그대로 재사용했다. `WebsiteOrderRecord.projectId`, `ProjectRecord.autoProvisioned`/
  `websiteOrderId` 옵셔널 필드 추가, `lib/audit/log.ts`에 `workspace.autoprovision` 액션 추가.
  `/developer/inquiries/[id]`에 "5. Project Workspace" 파이프라인 배지 추가.
- **`/projects`·`/projects/[id]`에 "고객 프로젝트" 표시 추가** — `ProjectRecord.websiteOrderId`
  존재 여부로 배지를 표시하고, 상세 페이지에는 연결된 WebsiteOrder 정보 카드를 추가(기존
  `GET /api/website-orders/[id]` 재사용, 새 API 없음).
- 신규 테스트 5개(`tests/aiJobs/worker.test.ts`의 `triggerWorkspaceProvisioning()` describe 블록).

### 변경 (Changed)

- **"고객 프로젝트" 식별 구조를 `Project + websiteOrderId`로 확정** — 처음에는 별도
  `lib/customerProjects` Domain(전용 Registry·API·관리 화면)으로 구현했으나, 아키텍처 검토
  결과 `ProjectRecord.websiteOrderId`(이미 존재, `triggerWorkspaceProvisioning()`이 채움)만으로
  "고객 프로젝트"를 완전히 식별할 수 있고 향후 목록/Dashboard/유지보수/AI 수정/자동 재배포
  기능도 전부 이 FK로 충족됨을 확인해, 별도 Domain을 두지 않고 기존 Project 구조 하나로
  단순화하기로 최종 확정했다. `source` 같은 추가 필드도 만들지 않았다 — `websiteOrderId`
  자체가 이미 유일한 식별 기준이자 WebsiteOrder→Client→AiJob→Website.outDir까지 이어지는
  체인 탐색용 FK이기 때문이다.

### 삭제 (Removed)

- **CustomerProject Domain 제거** — `lib/customerProjects/**`·`app/api/customer-projects/**`·
  `app/developer/customer-projects/**`·`tests/customerProjects/**` 전부 삭제. `lib/audit/log.ts`의
  `customerProject.create` 액션, `DeveloperNav`의 "Customer Project" 메뉴, `/developer/inquiries/[id]`의
  관련 호출·링크도 함께 원복. `processJob()`·`executeJob()`·`triggerDeployment()`·
  `triggerWorkspaceProvisioning()`·Deployment Pipeline·GitHub/Vercel Client·Website Builder는
  이 정리 과정에서 단 한 줄도 수정하지 않았다.

### 검증 (Verified)

- `npx tsc --noEmit`·`npx eslint`·`npm run build` 전부 통과, `npm test` 73 files/589 tests 전부
  통과(CustomerProject 도입 이전 기준선과 정확히 일치 — 회귀 0건).
- **Customer Inquiry Pipeline 실 운영 환경 E2E 검증 — Version 1 공식 완료**(`FINAL_E2E_REPORT_v5.md`) —
  `GITHUB_TOKEN`/`VERCEL_TOKEN`이 실제로 설정된 이 환경에서 dev 서버를 기동하고 검증 전용 임시
  계정으로 로그인해, 의뢰 접수 → 관리자 승인 → AiJob 생성 → AI 홈페이지 생성 → Project
  Workspace 자동 생성 → `ProjectRecord.websiteOrderId` 연결 → GitHub Repository 생성 →
  Commit/Push → Vercel Project 생성 → Production Deploy → Production URL 생성까지 11단계 전
  구간을 curl로 직접 실행. GitHub API·Vercel API로 각각 직접 재조회해 저장소 실존과 배포 상태
  (`readyState:"READY"`, `readySubstate:"PROMOTED"`, `target:"production"`)를 교차 확인했고,
  프로덕션 별칭(`https://{repoName}.vercel.app`)이 실제 HTTP 200으로 생성된 사이트를 반환함을
  확인. **11단계 전부 PASS.** 검증 중 `WebsiteOrderRecord.aiJobIds`가 항상 빈 배열로 남는 기존
  결함 1건을 발견(동작에는 영향 없음, `app/api/inquiries/route.ts`가 `addAiJobToWebsiteOrder()`를
  호출하지 않음 — 수정하지 않고 보고만 함). 검증에 사용한 dev 서버·임시 계정·데이터·CLI 부작용
  폴더는 전부 정리, 실제 생성된 GitHub 저장소/Vercel Project는 PASS 증거로 보존 중.

---

## 2026-07-15 (7)

### 추가 (Added)

- **Design Automation Phase 8 — Design Sync**: Phase 3(Wireframe)~7(Figma) 체인과 "Code" 사이의
  양방향 동기화를 지원하는 "Sync Engine". Change Detection·Version Compare·Patch Generation·
  Conflict Detection·Rollback을 전부 지원. AI Provider 호출 없는 순수 변환(Phase 6/7과 동일한
  원칙) — 이미 확정된 구조화 데이터로부터 결정론적으로 스냅샷을 만들고 서로 비교
  - `lib/design/{design-sync,design-sync-engine}.ts`(신규) — `design-sync.ts`는 타입 + fs-JSON
    registry(`lib/data/design-sync.json`, Review 하나당 SyncRecord 하나·`reviewId` 기준 upsert,
    Sync마다 `version` 자동 증가). `design-sync-engine.ts`는 fs 의존성 없는 순수 함수만
    담는다 — Wireframe 컴포넌트 인벤토리 + Design Token(Phase 7 Figma Export가 있으면 그 토큰,
    없으면 동일한 CNBIZ 팔레트로 폴백, `lib/design/figma-generator.ts`의 `DESIGN_TOKEN_SEED`를
    export로 전환해 재사용)으로부터 Design/Code 스냅샷을 결정론적으로 생성하고 비교
  - **"Code"가 실제 코드베이스가 아님**: 이 저장소에는 Design 레코드로부터 실제 파일을 생성해
    디스크에 쓰는 코드베이스가 없다(Website Builder v2는 완전히 별도 파이프라인) — "Code"는
    Wireframe/Design Token으로부터 결정론적으로 만들어지는 컴포넌트 코드 스냅샷(문자열)이며,
    "Code → Design" 방향은 선택적 `codeOverride`로 "코드가 이렇게 바뀌었다"를 시뮬레이션
  - **Conflict 판정**: `codeOverride`가 지금 이 Design으로부터 자동 생성될 코드와 다르고 **동시에**
    Design 쪽도 이전 동기화 이후 실제 바뀌었을 때만 충돌로 판정(`DESIGN_SYNC.md`의 "3. 최신 변경"
    우선순위를 코드화) — Design이 안 바뀌었다면 코드 변경은 그냥 받아들여지는 정상 갱신
  - `POST /api/design/sync`·`GET /api/design/sync/:id`·`POST /api/design/sync/compare`·
    `POST /api/design/sync/rollback`(신규, 요구사항 명시 엔드포인트) — `compare`는 `sync`와 동일한
    계산을 수행하되 저장하지 않음(Dashboard "Pending Changes" 미리보기). `GET /api/design/sync`
    (목록, 신규 추가)도 함께 제공
  - `/developer/design/sync`(신규) — Review+Direction 선택(+ Code Override JSON) → Compare/Sync →
    Sync Status·Conflicts·Version History(과거 버전마다 Rollback 버튼) 표시, Export JSON/Markdown.
    `/developer/design/figma`와 상호 링크("Design Sync →" / "← Figma") — `DeveloperNav` 무변경
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.sync.{start,complete,rollback,conflict}"` 4개
    추가(기존 20개 값 무변경), `app/developer/{audit-log,errors}/page.tsx` 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `designSyncCount`·`conflictCount`·
    `rollbackCount` 추가(같은 `lib/data/metrics.json`, 새 저장소 아님).
    `app/developer/metrics/page.tsx`·`components/developer/dashboard/MetricsWidget.tsx`에도 표시
    추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 10번에 기록
  - 테스트(신규): `tests/design/design-sync-engine.test.ts`(16개 — 스냅샷 생성, Code Override,
    Patch 생성 3가지 경로, Conflict 판정 4가지 경로, computeSync() 통합 시나리오),
    `tests/design/design-sync-registry.test.ts`(9개 — 생성/버전 자동증가/upsert/조회/Rollback
    append-only/not_found/version_not_found), `tests/design/design-sync-integration.test.ts`
    (4개 — engine+registry 실 fs 연동, 최초 sync·무변경 재sync·충돌 발생·충돌 후 Rollback으로
    복원까지 전체 라이프사이클) + 기존 `tests/metrics/registry.test.ts`에 3개 counter 케이스
    1개 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 4개 포함 정상 생성) ·
  `npm test`(59 files / 447 tests, 신규 29개 포함 — 전체 병렬 실행 시 무관한 기존 타이밍
  플레이크로 `tests/agents/taskQueue-retry.test.ts` 2건만 실패, 단독 재실행 시 3/3 통과 확인,
  이번 변경과 무관)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → curl로 Design Plan → Storyboard → Wireframe →
  Prototype → Claude Design → Review 생성 → **초기 Design→Code sync**(v1, in_sync, 23개 added
  patch) → **변경 없는 재-compare**(patch 0개, 비영속 확인) → **Code→Design + theme
  codeOverride, Design은 안 바뀐 상태**(v2, in_sync, 충돌 없이 정상 반영 — "Design 안 바뀌면
  코드 변경은 그냥 받아들여진다" 규칙 실증) → **Rollback을 v1으로**(v3, rolled_back, history에
  기존 2개 항목이 그대로 보존된 채 3번째 항목으로 추가됨, designSnapshot이 v1과 정확히 일치) →
  버전 없는 Rollback 시도(400)·존재하지 않는 syncId Rollback(404)·`GET /api/design/sync/:id`
  404 케이스 확인 → `/api/audit?action=design.sync.{start,complete,rollback}`·`/api/metrics`
  (`designSyncCount:2`/`rollbackCount:1`) 정상 집계 확인 → Playwright 실 브라우저로
  `/developer/design/sync`에서 Compare 클릭 → Pending Changes("변경사항이 없습니다") 정상 표시,
  Rollback 버튼 실제 클릭 → 페이지 새로고침 없이 Sync Status·Version History가 v4로 즉시
  갱신됨을 확인(콘솔 에러 0건) → `/developer/design/figma`의 "Design Sync →" 상호 링크 확인
- **Conflict 경로는 API 통합 테스트가 아닌 engine 단위 테스트로 검증**: 이 저장소의 현재 데이터
  모델에서는 Review가 하나의 고정된 Wireframe 체인에 불변으로 묶여 있어(재생성 시 항상 새
  레코드가 추가될 뿐 Review가 가리키는 체인 자체는 절대 바뀌지 않음), 실제 라이브 HTTP API로는
  "이 Review의 Design이 실제로 바뀌었다"는 상태를 조직적으로 재현할 수 없다 — 이는 결함이 아니라
  append-only 레지스트리 설계의 당연한 귀결. Conflict 판정 로직 자체는
  `tests/design/design-sync-engine.test.ts`(합성 스냅샷으로 "design이 바뀐 척" 구성)와
  `tests/design/design-sync-integration.test.ts`(실 fs 위에서 동일 시나리오)로 검증했고,
  `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 10번에 이 제약을 명시
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1~7과 동일한 이유
  (`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부
  종료·삭제
- `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(10번 섹션 추가, 상단 Status를 "Phase 1-8
  Implemented"로 갱신)

---

## 2026-07-15 (6)

### 추가 (Added)

- **Design Automation Phase 7 — Figma Import/Export**: Phase 6이 "Approved"로 전이시킨 Review
  위에서 Figma Import/Export를 제공하는 "Figma Engine". Import는 `FIGMA_API_TOKEN` 설정 시
  실제 Figma REST API(`GET /v1/files/:file_key`)를 호출해 Pages/Frames/Components를 가져오고,
  토큰이 없거나 호출/파싱이 실패하면 결정론적 기본값으로 폴백한다(Website Builder Content
  Engine과 동일한 resolve → parse → fallback 원칙). Export는 Phase 3(Wireframe)·Phase
  4(Prototype)·Phase 5(Claude Design) 체인을 Figma 구조(Pages/Frames/Components/Design
  Tokens/Assets)로 결정론적으로 변환하는 순수 변환(AI Provider 호출 없음)
  - `lib/design/{figma,figma-generator}.ts`(신규) — `figma.ts`는 타입 + fs-JSON registry
    (`lib/data/design-figma.json`). 하나의 `FigmaRecord`가 `importHistory`·`exportHistory`
    두 히스토리 배열을 모두 가지며, `(reviewId, figmaFileId)` 쌍으로 기존 레코드를 찾아
    upsert하고 `version`을 1씩 증가시킨다(Phase 4 Prototype과 동일한 자동 증가 패턴). Figma
    REST API가 임의의 Page/Frame/Component 생성 쓰기 엔드포인트를 제공하지 않는다는 실제 제약
    때문에, Export는 콘텐츠 자체를 항상 로컬에서 결정론적으로 만들고 Design Token(Variables,
    Enterprise 전용)만 실제 반영을 시도한다
  - `POST /api/design/figma/import`·`POST /api/design/figma/export`·`GET /api/design/figma/:id`
    (신규, 요구사항 명시 엔드포인트) — 응답에 `{figmaId, projectId, fileId, pages, components,
    tokens, assets}`를 그대로 포함하고, 전체 레코드는 `figma` 필드로 확장. `GET
    /api/design/figma`(목록, 신규 추가)도 함께 제공
  - **Approval Rule**(요구사항 5번) — Export는 대상 Review의 상태가 `"approved"`가 아니면 409를
    반환한다. Import는 Approved 상태를 요구하지 않는다(참고 자료 Import는 검토 이전에도 자유롭게
    수행 가능해야 한다는 판단, 요구사항 5번도 Export만 명시적으로 제한)
  - `/developer/design/figma`(신규) — Approved Review 선택 → Figma File ID/File Name 입력 →
    Import/Export 버튼 → Pages → Frames → Components → Design Tokens → Assets → History 순서로
    표시, Export JSON/Export Markdown 버튼. `/developer/design/review`와 상호 링크("Figma →" /
    "← Review")로 연결 — `DeveloperNav`는 변경하지 않음(Phase 2~6과 동일한 관례)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.figma.import"`·`"design.figma.export"` 추가
    (기존 18개 값 무변경), `app/developer/{audit-log,errors}/page.tsx`의 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `figmaImportCount`·`figmaExportCount` 추가
    (같은 `lib/data/metrics.json` 파일, 새 저장소 아님). `app/developer/metrics/page.tsx`·
    `components/developer/dashboard/MetricsWidget.tsx`에도 표시 추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 9번에 기록
  - 테스트(신규): `tests/design/figma-generator.test.ts`(14개 — 결정론적 폴백, 실제 Figma API
    응답 파싱, 네트워크 오류/비정상 응답 폴백)·`tests/design/figma-registry.test.ts`(9개 —
    생성/버전 자동증가/upsert/조회/히스토리)·`tests/design/figma-integration.test.ts`(5개 —
    생성기+레지스트리 실 fs 연동, Approval Rule 재현, Import→Export 단일 레코드 누적, 실제
    fetch를 사용한 무-토큰 폴백 end-to-end 1개 포함) + 기존 `tests/metrics/registry.test.ts`에
    2개 counter(figmaImportCount/figmaExportCount) 케이스 1개 추가

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 4개 포함 정상 생성) ·
  `npm test`(56 files / 417 tests 전부 통과, 신규 28개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → curl로 Design Plan → Storyboard → Wireframe →
  Prototype → Claude Design → Review 생성 파이프라인 전체를 실행 → **Export를 in_review 상태에서
  먼저 시도해 409 확인**("아직 승인되지 않았습니다") → Import는 같은 in_review 상태에서도 정상
  수행됨을 확인(200, `simulated:true`, `FIGMA_API_TOKEN` 미설정 환경이라 결정론적 폴백) → Review
  Approve → Export 재시도 → 200 확인(Wireframe의 4개 화면 → Figma Pages 4개·Frames 12개
  (desktop/tablet/mobile), Components 5종(Header/Hero/Card/Form/Footer), Design Tokens
  9종(Primary/Secondary/Success/Warning/Danger/Info/Neutral/Spacing Unit/Radius Medium),
  Assets 2종 — 전부 실제 Wireframe/디자인 시스템 팔레트 기준으로 정확히 파생됨을 확인) →
  `GET /api/design/figma/:id`·`GET /api/design/figma`(목록)·404 케이스 확인 →
  `/api/audit?action=design.figma.{import,export}`(정상 기록)·`/api/metrics`
  (`figmaImportCount:2`/`figmaExportCount:1` 정상 집계) 확인 → Playwright 실 브라우저로
  `/developer/design/figma`에서 요구사항 순서대로 Project~History 전 섹션 정상 렌더링(콘솔 에러
  0건), History 목록에 Import v1/v2·Export v3 순서로 표시 확인 → `/developer/design/review`의
  "Figma →" 상호 링크 확인(Review 상태 "Approved" 정상 반영) → `/developer/metrics`·
  `/developer/audit-log` 화면에 새 카운터/필터 정상 표시 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1~6과 동일한 이유
  (`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — Export
  route의 Approval Rule(409) 체크는 라우트 안의 단순 동등 비교라 별도 lib 함수로 추출하지
  않았고, 통합 테스트에서는 동일한 조건을 재현해 검증했으며 실제 라우트의 409 응답은 위 curl
  E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부
  종료·삭제
- `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(9번 섹션 추가, 상단 Status를 "Phase 1-7
  Implemented"로 갱신)

---

## 2026-07-15 (5)

### 추가 (Added)

- **Design Automation Phase 6 — Customer Review & Approval**: Phase 5(Claude Design의
  Design/UI/Component/Theme/Layout Prompt) 산출물을 대상으로 고객 검토 사이클(댓글·승인·
  반려·수정요청)을 지원하는 "Review Engine" + "Approval Engine". Phase 1~5와 달리 AI
  Provider 호출이 전혀 없는 순수 상태 기계 — Draft/In Review/Revision Requested/Approved/
  Rejected/Archived 6개 상태, Approve/Reject/Request Revision/Cancel Approval 4개 검증된
  전이 액션. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/review.ts`(신규, 순수 타입 + 상태 전이 규칙표 `APPROVAL_TRANSITIONS`) ·
    `lib/design/review-registry.ts`(신규, fs-JSON registry — `lib/data/design-reviews.json`,
    생성/조회/댓글/상태전이/보관) · `lib/design/approval.ts`(신규, 4개 액션의 유효성
    검증 후 review-registry의 상태 전이를 위임 — 별도 저장소 없음, "Do not create another
    storage" 요구사항 그대로 준수)
  - `POST /api/design/review`·`GET /api/design/review/:id`·`POST /api/design/approval`·
    `GET /api/design/approval/:id`(신규, 요구사항 명시 엔드포인트) — 응답에 요구사항 예시의
    `{reviewId, projectId, status, comments, history, version}`를 그대로 포함하고, 전체
    레코드는 `review` 필드로 확장. `GET /api/design/review`(목록)·
    `POST /api/design/review/:id/comment`(댓글 작성, 신규 추가)도 함께 제공.
    `GET /api/design/approval/:id`는 승인 전용 저장소가 없어 리뷰 레코드를 그대로 반환
  - `/developer/design/review`(신규) — Claude Design 선택 → Start Review → 요구사항이
    명시한 순서(Project → Requirement → Storyboard → Wireframe → Prototype → Claude
    Design → Review → Comments → Approval Status → History) 그대로 표시, Comment/Approve/
    Reject/Request Revision 버튼 + Export JSON/Markdown. `/developer/design/claude`와
    상호 링크로 연결(`DeveloperNav` 변경 없음)
  - **Auto Save**: 별도 저장 버튼 없이 댓글·상태 전이가 일어날 때마다 즉시 fs에 재저장
    (Phase 1~5의 fs-JSON registry와 동일한 즉시 쓰기 패턴)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.review.create"`·`"design.review.comment"`·
    `"design.review.approve"`·`"design.review.reject"`·`"design.review.revision"` 5개 추가
    (기존 13개 값 무변경), `app/developer/{audit-log,errors}/page.tsx`의 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `reviewCount`·`approvalCount`·
    `revisionCount` 3개 필드 추가(같은 `metrics.json` 파일, 새 저장소 아님).
    `app/developer/metrics/page.tsx`·`components/developer/dashboard/MetricsWidget.tsx`에도
    표시 추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 8번에 기록
  - 테스트(신규 29개): `tests/design/review-registry.test.ts`(13개)·
    `tests/design/approval.test.ts`(11개)·`tests/design/review-integration.test.ts`(4개,
    review-registry+approval 실 fs 연동, ClaudeDesign 체인 위 전체 라이프사이클 포함)·
    `tests/metrics/registry.test.ts`(1개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 5개 포함 정상 생성) ·
  `npm test`(53 files / 388 tests 전부 통과, 신규 29개 포함, 회귀 없음)
- 실 E2E: curl로 Design Plan → Storyboard → Wireframe → Prototype → Claude Design → Review
  생성 파이프라인 전체를 실행해 응답 shape(`reviewId`/`projectId`/`status`/`comments`/
  `history`/`version`) 확인 → 댓글 작성 → Request Revision(`in_review`→`revision_requested`)
  → 잘못된 전이(같은 상태에서 다시 revision) 시도 시 409와 명확한 오류 메시지 확인 →
  `revision_requested`에서 Approve(→`approved`) 확인 → `GET /api/design/review/:id`·
  `GET /api/design/approval/:id`(동일 레코드 반환)·둘 다 404 케이스 확인 →
  `/api/metrics`(`reviewCount`/`approvalCount`/`revisionCount` 정상 집계)·
  `/api/audit?action=design.review.{create,comment,approve,revision}`(전부 정상 기록) 확인
  → Playwright 실 브라우저로 `/developer/design/review`에서 요구사항 순서대로 Project~
  History 전 섹션 정상 렌더링(콘솔 에러 0건), 현재 상태(Approved)에서 Approve/Reject/
  Request Revision 버튼이 올바르게 비활성화됨을 확인, 실제 한글 타이핑으로 댓글 작성 →
  작성자가 로그인 사용자 이메일로 정확히 귀속됨을 확인(curl로 만든 이전 댓글에서 보였던
  한글 mojibake는 Git Bash 쉘 인코딩 문제였음을 재확인 — Phase 1 세션에서 이미 확인된 것과
  동일한 원인, 애플리케이션 버그 아님) → `/developer/design/claude`의 "Review →" 상호
  링크 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1~5와 동일한 이유
  (`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — 통합
  테스트는 라우트 바로 아래 계층까지 다루고 라우트 자체는 수동 curl/Playwright E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후
  전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 6`(신규 섹션) · `## Tests`·상단
  검증 요약 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(8번 섹션 추가)

---

## 2026-07-15 (4)

### 추가 (Added)

- **Design Automation Phase 5 — Claude Design Integration**: Phase 4(Prototype의 Screens/
  Interaction Map/Component Actions/Animation Previews/User Journeys) 위에서 실제 Claude
  Design(또는 다른 디자인/이미지 생성 툴)에 그대로 넘길 수 있는 Design/UI/Component/Theme/
  Layout Prompt 5종을 생성. Phase 1~4와 완전히 동일한 원칙 재사용 — `lib/ai/bridge.ts`의
  기존 `chatViaCli()` Provider bridge를 그대로 재사용해 AI에게 JSON 생성을 요청하고, Provider
  미설정이거나 응답 파싱에 실패하면 결정론적 기본값(`buildDefaultClaudeDesign()`, Prototype의
  화면·인터랙션·컴포넌트 액션·애니메이션·User Journey를 문장으로 직접 엮어 5종 프롬프트를
  구성)으로 전부-아니면-전무 폴백. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/claude-design.ts`(신규, 요구사항이 지정한 파일명 — 타입 + `lib/data/design-claude.json`
    fs registry) · `lib/design/claude-design-generator.ts`(신규, 생성 로직)
  - `POST /api/design/claude`·`GET /api/design/claude/:id`(신규, 요구사항 명시 엔드포인트) —
    응답에 Design/UI/Component/Theme/Layout Prompt 5종을 최상위에 그대로 노출하고, 전체
    레코드는 `claudeDesign` 필드로 확장(Phase 2~4의 `storyboard`/`wireframe`/`prototype`
    필드와 동일한 확장 방식). `GET /api/design/claude`(목록, 신규 추가)도 함께 제공
  - `/developer/design/claude`(신규) — Prototype 선택 → Generate → Project/Prototype 요약 →
    Design/UI/Component/Theme/Layout Prompt 5종 표시, Export JSON/Markdown.
    `/developer/design/prototype`와 상호 링크로 연결(`DeveloperNav` 변경 없음)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.claude.generate"` 추가(기존 12개 값 무변경),
    `app/developer/{audit-log,errors}/page.tsx`의 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `claudeDesignGenerationCount` 필드 추가
    (같은 `metrics.json` 파일, 새 저장소 아님) — 다른 Phase 카운터와 분리해 각각 구분 가능하게
    함. `app/developer/metrics/page.tsx`·`components/developer/dashboard/MetricsWidget.tsx`에도
    표시 추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 7번에 기록
  - 테스트(신규 25개): `tests/design/claude-design-generator.test.ts`(14개)·
    `tests/design/claude-design-registry.test.ts`(7개)·
    `tests/design/claude-design-integration.test.ts`(4개, 실 fs 연동 3개 + 실제 CLI
    서브프로세스 end-to-end 1개)·`tests/metrics/registry.test.ts`(1개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 2개 포함 정상 생성) ·
  `npm test`(50 files / 359 tests 전부 통과, 신규 25개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → curl로 Design Plan → Storyboard → Wireframe →
  Prototype → Claude Design 생성 파이프라인 전체를 실행해 API 응답 shape(`claudeDesignId`/
  `projectId`/5종 프롬프트) 확인 → `GET /api/design/claude/:id`·`GET /api/design/claude`(목록)·
  404 케이스 확인 → Playwright 실 브라우저로 `/developer/design/claude`에서 Project/Prototype
  요약과 Design/UI/Component/Theme/Layout Prompt 5개 카드가 실제 생성된 콘텐츠로 정상
  렌더링됨을 확인, History 목록에 항목 표시 확인, `/developer/design/prototype`의 "Claude
  Design →" 상호 링크와 `/developer/design/claude`의 "← Prototype" 링크 확인 →
  `/api/audit?action=design.claude.generate`(정상 기록)·`/api/metrics`
  (`claudeDesignGenerationCount`가 다른 Phase 카운터와 독립 집계) 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1~4와 동일한 이유
  (`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — 통합
  테스트는 라우트 바로 아래 계층까지 다루고 라우트 자체는 수동 curl/Playwright E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후
  전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 5`(신규 섹션) · `## Tests`·상단
  검증 요약 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(7번 섹션 추가)

---

## 2026-07-15 (3)

### 추가 (Added)

- **Design Automation Phase 4 — Prototype Generator**: Phase 3(Wireframe의 화면별 Desktop Layout 컴포넌트 구성) 위에서 Click Flow·Navigation Flow·Screen Transition·Interaction Map·Component Actions·User Journey·Animation Preview·Prototype Preview를 생성. Phase 1~3과 완전히 동일한 원칙(`chatViaCli()` 재사용, 전부-아니면-전무 파싱·결정론적 폴백) 재사용. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/prototype.ts`(신규, 요구사항이 지정한 파일명 — 타입 + `lib/data/design-prototypes.json` fs registry. 요구사항의 "Version" 지원: `PrototypeRecord.version`이 동일 `wireframeId` 재생성 시 자동으로 1씩 증가, 기존 레코드는 덮어쓰지 않고 그대로 보존) · `lib/design/prototype-generator.ts`(신규, 생성 로직 — 13종 고정 컴포넌트 팔레트별 결정론적 인터랙션·애니메이션 정의(`COMPONENT_BEHAVIOR`)를 화면 구성에 매핑, 대표 컴포넌트 우선순위로 단일 Click Flow 생성)
  - `POST /api/design/prototype`·`GET /api/design/prototype/:id`(신규, 요구사항 명시 엔드포인트) — 응답에 요구사항의 `{prototypeId, projectId, screens, interactions, transitions, journey, preview}`를 그대로 포함하고, Dashboard가 필요로 하는 나머지 상세(clickFlows/navigationFlow/componentActions/animationPreviews)는 `prototype` 필드로 확장. `GET /api/design/prototype`(목록, 신규 추가)도 함께 제공
  - `/developer/design/prototype`(신규) — Wireframe 선택 → Generate → 요구사항이 명시한 순서(Project → Storyboard → Wireframe → Prototype Preview → Interaction Flow → Screen Transition → Journey → Export) 그대로 표시, Export JSON/Markdown. `/developer/design/wireframe`와 상호 링크로 연결(`DeveloperNav` 변경 없음)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.prototype.generate"` 추가(기존 11개 값 무변경, detail에 버전 번호 포함), `app/developer/{audit-log,errors}/page.tsx`의 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `prototypeGenerationCount` 필드 추가(같은 `metrics.json` 파일, 새 저장소 아님) — 다른 Phase 카운터와 분리해 각각 구분 가능하게 함. `app/developer/metrics/page.tsx`·`components/developer/dashboard/MetricsWidget.tsx`에도 표시 추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 6번에 기록
  - 테스트(신규 32개): `tests/design/prototype-generator.test.ts`(19개)·`tests/design/prototype-registry.test.ts`(8개, version 자동 증가 포함)·`tests/design/prototype-integration.test.ts`(5개, 실 fs 연동 4개(버전 증가 시나리오 포함) + 실제 CLI 서브프로세스 end-to-end 1개)·`tests/metrics/registry.test.ts`(1개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 2개 포함 정상 생성) · `npm test`(47 files / 333 tests 전부 통과, 신규 32개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → curl로 Design Plan → Storyboard → Wireframe → Prototype 생성 파이프라인 전체를 실행해 API 응답 shape(`prototypeId`/`projectId`/`screens`/`interactions`/`transitions`/`journey`/`preview`) 확인, 동일 wireframeId로 재생성해 `version` 1→2 자동 증가 확인 → Playwright 실 브라우저로 `/developer/design/prototype`에서 "Generate Prototype" 클릭을 반복해 v3까지 생성 → History에 v1/v2/v3 모두 표시 → Project/Storyboard/Wireframe/Prototype Preview/Interaction Flow/Screen Transition/Journey가 요구사항 순서대로 정상 렌더링(콘솔 에러 0건) → Export JSON/Export Markdown 버튼이 실제 파일 다운로드를 트리거함을 확인 → `/developer/design/wireframe`의 "Prototype →" 상호 링크 확인 → `/api/audit?action=design.prototype.generate`(버전 번호 포함 정상 기록)·`/api/metrics`(`prototypeGenerationCount`가 다른 카운터와 독립 집계)·`/developer/metrics`·`/developer/audit-log` 화면에 새 카운터/필터 정상 표시·`GET /api/design/prototype/:id`·404 케이스 전부 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1~3과 동일한 이유(`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — 통합 테스트는 라우트 바로 아래 계층까지 다루고 라우트 자체는 수동 curl/Playwright E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 4`(신규 섹션) · `## Tests`·상단 검증 요약 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(6번 섹션 추가)

---

## 2026-07-15 (2)

### 추가 (Added)

- **Design Automation Phase 3 — Wireframe Generator**: Phase 2(Storyboard의 Screen Description `keyElements`) 위에서 Desktop/Tablet/Mobile Layout·Component Layout·Responsive Layout·Screen Sections을 생성. Phase 1·2와 완전히 동일한 원칙(`chatViaCli()` 재사용, 전부-아니면-전무 파싱·결정론적 폴백) 재사용. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/wireframe.ts`(신규, 요구사항이 지정한 파일명 — 13종 고정 컴포넌트 팔레트(Header/Navigation/Sidebar/Hero/Card/Form/Table/Dashboard/Footer/Modal/Button/Search/Pagination) 타입 + `lib/data/design-wireframes.json` fs registry) · `lib/design/wireframe-generator.ts`(신규, 생성 로직 — `keyElements`를 13종 컴포넌트로 정규화해 Header/Navigation/Hero/Main Content/Footer 섹션으로 그룹화, breakpoint당 columns 12/8/4 차등 부여)
  - `POST /api/design/wireframe`·`GET /api/design/wireframe/:id`(신규, 요구사항 명시 엔드포인트) — 응답에 요구사항의 `{wireframeId, projectId, layouts, components, responsive}`를 그대로 포함하고, Dashboard가 필요로 하는 나머지 상세는 `wireframe` 필드로 확장. `GET /api/design/wireframe`(목록, 신규 추가)도 함께 제공
  - `/developer/design/wireframe`(신규) — Storyboard 선택 → Generate → Project/Responsive Layout/Component Layout/화면별 Desktop·Tablet·Mobile Layout 표시, Export JSON/Markdown. `/developer/design/storyboard`와 상호 링크로 연결(`DeveloperNav` 변경 없음)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.wireframe.generate"` 추가(기존 10개 값 무변경), `app/developer/{audit-log,errors}/page.tsx`의 라벨/톤/필터 맵 갱신
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `wireframeGenerationCount` 필드 추가(같은 `metrics.json` 파일, 새 저장소 아님) — `aiTaskCount`·`storyboardGenerationCount`와 분리해 각각 구분 가능하게 함. `app/developer/metrics/page.tsx`·`components/developer/dashboard/MetricsWidget.tsx`에도 표시 추가
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 5번에 기록
  - 테스트(신규 25개): `tests/design/wireframe-generator.test.ts`(15개)·`tests/design/wireframe-registry.test.ts`(6개)·`tests/design/wireframe-integration.test.ts`(4개, 실 fs 연동 3개 + 실제 CLI 서브프로세스 end-to-end 1개)·`tests/metrics/registry.test.ts`(1개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 2개 포함 정상 생성) · `npm test`(44 files / 300 tests 전부 통과, 신규 25개 포함, 회귀 없음 — `tests/providers/status.test.ts`의 1건 타임아웃은 병렬 실행 시 네트워크 자원 경합으로 인한 기존 무관 플레이크로 확인, 단독 재실행 시 7/7 통과)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → curl로 Design Plan → Storyboard → Wireframe 생성 파이프라인 전체를 실행해 API 응답 shape(`wireframeId`/`projectId`/`layouts`/`components`/`responsive`) 확인 → Playwright 실 브라우저로 `/developer/design/wireframe`에서 "Generate Wireframe" 클릭 → History 갱신 → Project/Responsive Layout/Component Layout/화면별 3-breakpoint(Desktop·Tablet·Mobile) Layout 정상 렌더링 확인(콘솔 에러 0건) → Export JSON/Export Markdown 버튼이 실제 파일 다운로드를 트리거함을 확인 → `/developer/design/storyboard`의 "Wireframe →" 상호 링크 확인 → `/api/audit?action=design.wireframe.generate`(정상 기록)·`/api/metrics`(`wireframeGenerationCount`가 `storyboardGenerationCount`·`aiTaskCount`와 독립 집계)·`/developer/metrics`·`/developer/audit-log` 화면에 새 카운터/필터 정상 표시·`GET /api/design/wireframe/:id`·404 케이스 전부 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1·2와 동일한 이유(`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — 통합 테스트는 라우트 바로 아래 계층까지 다루고 라우트 자체는 수동 curl/Playwright E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 3`(신규 섹션) · `## Tests`·상단 검증 요약 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(5번 섹션 추가)

---

## 2026-07-15

### 추가 (Added)

- **Design Automation Phase 2 — Storyboard Generator**: Phase 1(Requirement Analysis/Feature List/Site Map/User Flow/Screen List) 위에서 Screen Flow/User Journey/Navigation Flow/Page Sequence/Screen Description을 생성. Phase 1과 완전히 동일한 원칙(`chatViaCli()` 재사용, 전부-아니면-전무 파싱·결정론적 폴백) 재사용. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/storyboard.ts`(신규, 요구사항이 지정한 파일명 — 타입 + `lib/data/design-storyboards.json` fs registry) · `lib/design/storyboard-generator.ts`(신규, 생성 로직)
  - `POST /api/design/storyboard`·`GET /api/design/storyboard/:id`(신규, 스펙 명시 엔드포인트) — 응답에 스펙의 `{storyboardId, projectId, screens, flow}`를 그대로 포함하고, Dashboard가 필요로 하는 나머지 상세는 `storyboard` 필드로 확장. `GET /api/design/storyboard`(목록, 신규 추가)도 함께 제공
  - `/developer/design/storyboard`(신규) — Plan 선택 → Generate → Project/Site Map/Screen List/Screen Flow/Navigation Flow/User Journey 표시, Export JSON/Markdown. `/developer/design`과 상호 링크로 연결(`DeveloperNav` 변경 없음)
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.storyboard.generate"` 추가(기존 9개 값 무변경)
  - `lib/metrics/registry.ts`의 `MetricsCounters`에 `storyboardGenerationCount` 필드 추가(같은 `metrics.json` 파일, 새 저장소 아님) — `aiTaskCount`와 분리해 "AI 호출 횟수"와 "Storyboard 생성 횟수"를 구분 가능하게 함
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md` 4번에 기록
  - 테스트(신규 25개): `tests/design/storyboard-generator.test.ts`(14개)·`tests/design/storyboard-registry.test.ts`(6개)·`tests/design/storyboard-integration.test.ts`(4개, 실 fs 연동 3개 + 실제 CLI 서브프로세스 end-to-end 1개)·`tests/metrics/registry.test.ts`(1개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 2개 포함 정상 생성) · `npm test`(41 files / 274 tests 전부 통과, 신규 25개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → Phase 1 Design Plan 생성 → 그 Plan으로 Storyboard 생성 → Project/Site Map/Screen List/Screen Flow/Navigation Flow/User Journey 전부 정상 렌더링(실 브라우저 한글 타이핑, mojibake 없음) 확인 → Export JSON/Markdown 실제 파일 다운로드 확인(Markdown 형식 정상) → `/api/audit?action=design.storyboard.generate`·`/api/metrics`(`storyboardGenerationCount:1`이 `aiTaskCount:1`과 독립 집계)·`GET /api/design/storyboard/:id`·404 케이스 전부 확인
- 실제 라우트 핸들러를 vitest에서 직접 호출하는 통합 테스트는 Phase 1과 동일한 이유(`next/headers`의 `cookies()`가 요청 컨텍스트 밖에서 예외)로 불가능함을 재확인 — 통합 테스트는 라우트 바로 아래 계층까지 다루고 라우트 자체는 수동 E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 2`(신규 섹션) · `## Tests` 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(4번 섹션 추가)

---

## 2026-07-14 (11)

### 추가 (Added)

- **Design Automation Phase 1**: `docs/03_DESIGN/{DESIGN_AUTOMATION_MASTER,CLAUDE_DESIGN_INTEGRATION,FIGMA_INTEGRATION,DESIGN_SYNC,DESIGN_WORKFLOW}.md` 스펙 중 Phase 1(Requirement Analysis/Feature List/Site Map/User Flow/Screen List)만 구현. Storyboard/Wireframe/Prototype/Claude Design 연동/Figma/Design Sync/고객 승인 Workflow는 의도적으로 Phase 2 이후로 남김. 기존 API·타입은 하나도 변경하지 않고 전부 additive
  - `lib/design/{types,generator,registry}.ts`(신규) — 입력(Project Name/Type/Requirements/Target Users)을 받아 기존 `lib/ai/bridge.ts`의 `chatViaCli()`(Website Builder Content Engine·AI Studio와 동일한 CLI 브릿지, 신규 의존성 없음)로 AI에게 JSON 생성을 요청하고, 파싱 실패/Provider 미설정 시 결정론적 기본값(`buildDefaultDesignPlan()`)으로 전부-아니면-전무 폴백. `lib/data/design-plans.json`에 기존 registry 패턴과 동일하게 저장
  - `POST/GET /api/design/requirements`(신규) — 스펙 문서(`CLAUDE_DESIGN_INTEGRATION.md` 14번)에 명시된 엔드포인트. 5종 산출물을 한 번에 생성/조회(스펙의 Dashboard Integration도 5종을 "Requirements" 메뉴 하나로 묶어 보여주므로 API를 쪼개지 않음)
  - `/developer/design`(신규) — 입력 폼 + 생성 이력 + 5종 산출물 상세 뷰. `DeveloperNav`에 "Design" 링크 추가(Workflow Center와 Website Builder 사이), Dashboard Home에 `DesignPlansWidget`(신규) 추가
  - `lib/audit/log.ts`의 `AuditAction`에 `"design.generate"` 추가(기존 8개 값 무변경) + 기존 `aiTaskCount` 카운터 재사용(Operations & Observability v1.1 인프라 재사용, 새 저장소 없음)
  - 문서와 실제 구현의 차이는 `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(신규 작성, 원래 빈 파일이었음)에 기록
  - 테스트(신규 21개): `tests/design/generator.test.ts`(12개)·`tests/design/registry.test.ts`(5개)·`tests/design/integration.test.ts`(4개, 실 fs 연동 3개 + 실제 CLI 서브프로세스 end-to-end 1개)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(신규 페이지 1개·API 1개 포함 정상 생성) · `npm test`(38 files / 249 tests 전부 통과, 신규 21개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → Playwright로 실제 한글을 타이핑해 Design Plan 생성 → 5종 산출물 전부 정상 렌더링 확인 → `/api/audit?action=design.generate`·`/api/metrics`의 `aiTaskCount` 갱신 확인. curl로 먼저 시도했을 때 한글이 깨져 보인 것은 Git Bash on Windows의 쉘 인코딩 문제였음을 Playwright 실 브라우저 입력으로 재확인(애플리케이션 버그 아님)
- 실제 라우트 핸들러(`app/api/design/requirements/route.ts`)를 vitest에서 직접 호출하는 통합 테스트를 시도했으나, `getCurrentActorEmail()`이 쓰는 `next/headers`의 `cookies()`가 실제 Next.js 요청 컨텍스트 밖에서는 예외를 던짐을 확인(이 저장소의 다른 라우트도 이 방식으로 테스트되지 않는 이유와 동일) — 통합 테스트는 라우트 바로 아래 계층(generator+registry)까지만 다루고, 라우트 자체는 기존 관례대로 수동 curl/Playwright E2E로 검증
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, 전부 `.gitignore` 대상)는 검증 후 전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Design Automation Phase 1`(신규 섹션) · `## Documentation`·`## Tests` 갱신, `docs/03_DESIGN/DESIGN_AUTOMATION_MASTER.md`(신규, 원래 빈 파일)

---

## 2026-07-14 (10)

### 추가 (Added)

- **Operations & Observability v1.1**: v1.0 릴리스·Production Validation 완료 이후 핵심 기능은 변경하지 않고 운영 가시성만 보강. 기존 API·타입은 하나도 수정하지 않고 전부 새 파일 추가 또는 기존 모듈에 새 export를 얹는 방식(additive)으로만 구현
  - **Audit Log**(`lib/audit/log.ts`, 신규) — Login/Logout/Marketplace publish·install·remove/Website 생성/AI Task 실행(+ Build 실행)을 `lib/data/audit-log.json`에 영구 기록(500건 상한, 오래된 항목부터 트리밍) — 기존 `eventBus.ts`(인메모리 200건, 재시작 시 소실)와 달리 디스크에 남는다. `lib/audit/actor.ts`(신규)가 `app/api/auth/me/route.ts`와 동일한 패턴(`next/headers`의 `cookies()` + 기존 `getCurrentUser()`)으로 actor를 구함. `/developer/audit-log`(신규) + `GET /api/audit`
  - **Metrics**(`lib/metrics/registry.ts`, 신규) — Build/Website 생성/AI Task/Marketplace 설치 4개 영구 카운터(`lib/data/metrics.json`) + 기존 `lib/ai/bridge.ts`의 `listUsageViaCli()`를 그대로 재사용한 Provider usage. `/developer/metrics`(신규) + `GET /api/metrics` + Dashboard Home의 `MetricsWidget`(9번째 위젯)
  - **Health Dashboard 확장**(`lib/health/checks.ts`) — 신규 export `getSystemInfo()`로 CPU(코어·모델·부하율)·Memory·Node version·Server Uptime·Active Sessions 추가. CPU 부하율은 Windows에서 `os.loadavg()`가 항상 `[0,0,0]`을 반환하는 제약 때문에 `os.cpus()` tick을 100ms 간격으로 직접 샘플링(신규 의존성 없음). Active Sessions는 `lib/auth/session.ts`에 신규 export `countActiveSessions()` 추가. 기존 Git/Disk/Build/Tests/Coverage는 무변경
  - **Backup**(`lib/backup/registry.ts`, 신규) — Provider 설정(`.runtime/config/providers.json`, 비밀값이 아닌 `${ENV_VAR}` 참조만 담아 안전)·Prompt(`lib/data/prompts.json`)·Workflow(`lib/data/workflows.json`)를 하나의 JSON으로 export/import. 부분 번들 복원 지원(있는 섹션만 복원). `/developer/backup`(신규) + `GET /api/backup/export`·`POST /api/backup/import`
  - **Error Report**(`/developer/errors`, 신규) — 새 저장소 없이 Audit Log에서 `success:false`만 필터링(`GET /api/errors`)
  - `DeveloperNav`에 Audit Log·Metrics·Backup·Error Report 4개 링크 추가
  - 테스트(신규 20개): `tests/audit/log.test.ts`(7개)·`tests/metrics/registry.test.ts`(5개)·`tests/backup/registry.test.ts`(5개)·`tests/health/checks.test.ts`(1개 추가)·`tests/auth/session.test.ts`(2개 추가)

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(90개 라우트 정상 생성) · `npm test`(35 files / 228 tests 전부 통과, 신규 20개 포함, 회귀 없음)
- 실 E2E: 검증 전용 임시 계정으로 로그인 → `/api/audit`에 로그인 이벤트 실제 기록 확인 → `/api/metrics`가 카운터+실제 Provider usage를 반환함을 확인 → `/api/backup/export`가 configuration/prompts/workflows를 정상 반환함을 확인 → 존재하지 않는 패키지로 marketplace install 실패를 유발해 `/api/errors`에 그 실패가 나타나고 `marketplaceInstallCount`가 실패에도 불구하고 증가함을 확인 → `/api/health`의 `system` 필드(CPU 8코어·실제 모델명·Memory·Node v24.18.0·Uptime·Active Sessions)가 실제 머신 값을 반환함을 확인. Playwright로 Audit Log·Metrics·Backup·Error Report·Health(확장분) 5개 페이지 전부 렌더링·실데이터 표시·Export 파일 다운로드까지 확인
- 검증에 사용한 dev 서버·임시 계정·데이터(`lib/data/*`, `.runtime/`, 전부 `.gitignore` 대상)는 검증 후 전부 종료·삭제
- `docs/REPOSITORY_INDEX.md` — `## Operations & Observability v1.1`(신규 섹션) · `## Dashboard`·`## Tests` 갱신

---

## 2026-07-14 (9)

### 추가 (Added)

- **Production Validation — AI Business OS v1.0 RC + AI Provider Integration v1.1을 실 서비스 관점에서 검증**: 새 기능은 추가하지 않고, 4개 트랙(Provider·Marketplace·Website Builder·Dashboard)을 실제 CLI 실행·실제 브라우저 로그인 세션·실제 파일시스템 검증으로 확인. 전체 근거는 `docs/PRODUCTION_VALIDATION.md`(신규)
  - **Provider Validation**: 이 환경에 실 API 키(OpenAI/Anthropic/Gemini/OpenRouter)와 로컬 Ollama가 없어(직접 확인), 사용자 확인을 거쳐 재시도·타임아웃은 mock으로 실 검증하고 Health Check/Chat/Streaming의 실제 vendor 응답은 미검증 상태로 명시적으로 남김. `tests/ai-platform-cli/provider-retry.test.ts`에 `TIMEOUT` 코드 경로(`AbortController` 실제 만료 → 재시도 가능) 전용 테스트 2개 신규 추가
  - **Marketplace Validation**: `agents/changelog-writer`(신규) — 이 저장소의 `docs/01_PMO/CHANGELOG.md` 작성 규칙(추가/변경/수정/검증 섹션, 날짜 헤딩, "왜" 중심 서술)을 따르는 CHANGELOG 초안 작성 Agent를 placeholder 없이 실 콘텐츠로 작성해 마켓플레이스에 실제로 게시(`marketplace/agents/changelog-writer/`, `marketplace/index.json`). publish/search/install/update/remove 전체 라이프사이클을 스크래치 디렉터리에서 실제 실행해 검증(재설치 시 `DUPLICATE_PACKAGE`, 미설치 제거 시 `NOT_FOUND` 등 의도된 실패 경로 포함)
  - **Website Builder Validation**: `ai website create`로 SaaS(→`landing` 매핑)/Restaurant/Dental Clinic/Portfolio/E-commerce 5개 사이트를 스크래치 디렉터리에 생성 후 각각 `npm install`/`npm run build`/`npm run lint` 전부 통과 확인(18개 라우트, 경고 0건). 파이프라인 자체의 버그는 발견되지 않음
  - **Dashboard Validation**: 검증 전용 임시 계정으로 실제 로그인 세션을 만들어 Login/Provider Status/Marketplace/Website Builder/AI Workspace 5개 화면을 Playwright로 확인, 전부 실 데이터 기준 정상 동작(Marketplace 화면에 방금 게시한 `changelog-writer`가 실제로 표시됨)

### 수정 (Fixed)

- **`marketplace/manifest.json`의 카테고리별 `count`가 `ai marketplace publish` 실행 후에도 자동 갱신되지 않던 문제**: `publishPackages()`는 `marketplace/index.json`만 갱신하고 카탈로그 설명용 정적 메타데이터인 `marketplace/manifest.json`은 건드리지 않는 것이 기존 설계임을 확인. 실제 게시 후 `count`가 실제와 어긋나 있어(agents: 0 → 실제 1) 정적 값만 수동으로 교정(자동 동기화 로직 추가는 새 기능이라 이번 범위에서 제외)
- **`tests/marketplace/registry.test.ts`가 저장소의 실제 `marketplace/manifest.json`이 "항상 count 0"이라고 하드코딩되어 있던 문제**: 실제로 패키지를 게시하자마자 깨지는 테스트였음을 이번 검증에서 발견 — 특정 개수를 단언하는 대신 "실제 파일을 읽어 coherent한 구조를 만드는지"만 검증하도록 견고하게 수정

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(64개 라우트 정상 생성) · `npm test`(32 files / 208 tests 전부 통과, 신규 Timeout 테스트 2개 포함, 회귀 없음)
- Website Builder 검증 중 재현된 기존 문서화된 부수 효과(Planning Agent 스캐폴딩이 `--out`과 무관하게 `process.cwd()` 기준 실 저장소에 생성됨, `docs/01_PMO/CHANGELOG.md` 2026-07-14 (3)/(4) 참고)를 검증 후 수동으로 정리(코드 수정 없음), dev 서버·임시 로그인 계정(`lib/data/*`, 전부 `.gitignore` 대상)도 검증 후 전부 종료·삭제
- `docs/PRODUCTION_VALIDATION.md`(신규) · `docs/REPOSITORY_INDEX.md`(`## Production Validation` 신규 섹션, `## AI Provider Integration v1.1`·`## Marketplace`·`## Remaining TODO`·`## Recommended Next Tasks` 갱신) 작성/갱신

---

## 2026-07-14 (8)

### 추가 (Added)

- **AI Provider Integration v1.1**: AI Platform v1(2026-07-14 (7))의 provider 호출 계층을 보강 — 새 provider·새 실행 경로를 추가하지 않고 기존 5-vendor 구조(Anthropic/OpenAI/Gemini/Ollama/OpenRouter) 위에 재시도·스트리밍·Dashboard 라이브 헬스체크 3가지를 추가
  - **재시도**: `packages/cli/src/providers/provider.ts`의 `providerFetchJson()`/`providerFetchSseStream()`이 공유하는 `withRetry()`(지수 백오프, 기본 3회 시도) — `TIMEOUT`·네트워크 레벨 실패·429·5xx만 재시도하고 401/403/400 등 4xx는 즉시 던진다(`isRetryableError()`)
  - **스트리밍**: `AIProvider.chatStream?()`(신규, `ChatStreamChunk` 타입) — Anthropic/OpenAI에 SSE 파싱 기반으로 구현. `providerFetchSseStream()`(신규, `provider.ts`)이 `text/event-stream` 응답을 `{event?, data}` 이벤트로 파싱. `ProviderManager.streamComplete()`(신규, `manager.ts`)가 `complete()`와 동일한 resolve→attempt→simulate 폴백 의미론을 스트리밍으로 재구현(chatStream 미지원 provider는 `chat()`으로 자동 폴백). `ai chat --stream`(신규 플래그) 추가
  - **Dashboard Provider Status 라이브 체크**: `lib/providers/status.ts`의 OpenAI/Gemini 판정을 "env var 존재 여부"에서 "실제 모델 목록 엔드포인트 호출"로 교체(`checkLiveApiProvider()`, 신규) — 키 없음(Not Configured, 호출 없음) / 키 있음+호출 성공(Configured, 실제 모델명) / 키 있음+호출 실패(Unreachable)를 정확히 구분
  - 테스트(신규 17개): `tests/ai-platform-cli/provider-retry.test.ts`(9개, 재시도/비재시도 조건·SSE 청크 경계 분할 파싱), `tests/ai-platform-cli/streaming.test.ts`(8개, Anthropic/OpenAI `chatStream()`·`ProviderManager.streamComplete()`의 폴백/전파/사용량 기록)

### 수정 (Fixed)

- `tests/providers/status.test.ts`의 "OpenAI/Gemini 키 미설정 시 fetch가 전혀 호출되지 않는다"는 기존 assertion이 실제로는 항상 실패하는 버그를 발견·수정 — `getProviderStatuses()`가 Ollama 체크도 병렬로 항상 `fetch`하므로 공유 mock에 호출이 기록됨. "OpenAI/Gemini URL로는 호출되지 않는다"로 단언 범위를 좁혀 수정

### 검증 (Verified)

- `npx tsc --noEmit`(0 errors) · `npm run build`(루트, 64개 라우트 정상 생성) · `npm test`(32 files / 206 tests 전부 통과, 신규 17개 포함, 회귀 없음)
- `docs/REPOSITORY_INDEX.md` — `## AI Provider Integration v1.1`(신규 섹션) · `## Dashboard`(AI Workspace 라이브 체크 반영) · `## Tests`(카운트 갱신) · `## Remaining TODO` · `## Recommended Next Tasks` 갱신

---

## 2026-07-14 (7)

### 추가 (Added)

- **AI Platform v1 — AI-first operating system 레이어**: 기존에 이미 실존하던 `ProviderManager`(Anthropic/OpenAI/Gemini/Ollama, `complete()`의 resolve→chat→simulate 폴백)·Task Queue(`lib/agents/taskQueue.ts`)·Prompt 버전 관리(`lib/prompts/registry.ts`)는 그대로 재사용하고, Chat/Code/Content 실행 UI·5번째 vendor·API Key 쓰기 경로·실제 연결 확인·Task 재시도·Prompt 카테고리/변수/미리보기·CLI 노출·토큰 사용량 추적 등 실제로 비어있던 부분만 구현
  - **AI Provider Manager**: `packages/cli/src/providers/openrouter.ts`(신규, 5번째 vendor). `ProviderManager.setProviderConfig()`(신규, API Key/host 쓰기 경로). `{openai,anthropic,gemini,openrouter}.validate()`를 "API 키 존재 여부만 확인"에서 자기 `.models()`를 실제로 호출하는 라이브 헬스체크로 교체(Ollama의 기존 패턴과 통일). 4개 vendor `chat()` 응답에서 `usage` 파싱 추가, `complete()` 내부 단일 지점에서 `.runtime/usage.json`에 토큰 사용량 기록(신규 `providers/usage.ts`). `ai provider set-key`·`ai provider usage`(신규), `ai models`(신규 top-level)
  - **Prompt Library**: `PromptRecord.category`·`PromptVersion.variables`(신규 필드, 레거시 레코드 자동 보정). `lib/prompts/render.ts`(신규, 미리보기 전용 `{{key}}` 치환) + `POST /api/prompts/[id]/preview`(신규). `/developer/prompts`(신규 페이지). CLI 쪽 `packages/cli/src/promptLibrary/registry.ts`(신규, Dashboard와 동일한 `lib/data/prompts.json`을 공유) + `ai prompt {list,show,create,preview,execute}`(신규)
  - **AI Task Runner**: `taskQueue.retry(id)`(신규, Failed Task만 재-enqueue) + `POST /api/agents/tasks/[id]/retry`(신규) + `/developer/ai/tasks`(신규, 전체 이력 테이블). CLI는 Dashboard의 in-memory Task Queue를 별도 프로세스에서 관찰할 수 없다는 실제 아키텍처 경계 때문에 자체 원장(`packages/cli/src/tasks/ledger.ts`, `.runtime/tasks.json`) 사용, `ai task {list,show,retry}`(신규)
  - **AI Workspace**: `/developer/ai`에 "AI Studio" 섹션 신규 추가(Chat/Code/Content 3개 프리셋, 동일 UI·동일 API 공유). `POST /api/ai/chat`(신규, CLI shell-out 브리지) ← `ai chat`(신규, `ProviderManager.complete()` 재사용). Website Generation/Workflow Execution은 기존 페이지로의 quick-link 카드로 처리(재구현 없음)
  - **Dashboard Integration**: `ProviderStatusWidget`·`TokenUsageWidget`(신규) → Dashboard Home 그리드에 추가(8개 위젯). `RunningTasksWidget`/`RecentActivityWidget`은 이미 요구사항을 충족해 무변경
  - 테스트(신규 43개): `tests/ai-platform-cli/{openrouter,provider-config,usage,prompt-library,task-ledger}.test.ts`(23개)·`tests/prompts/{registry,render}.test.ts`(11개)·`tests/agents/taskQueue-retry.test.ts`(3개)·`tests/ai/bridge.test.ts`(6개)

### 수정 (Fixed)

- **`ProviderManager.readProvidersConfig()`가 모듈 스코프 `DEFAULT_CONFIG` 객체를 참조로 반환하던 버그**: 설정 파일이 아직 없는 cwd에서는 이 함수가 `DEFAULT_CONFIG` 리터럴을 그대로(clone 없이) 반환하고 있었음. 신규 `setProviderConfig()`(및 기존 `setDefaultProvider()`도 동일)가 반환값을 직접 mutate하는 방식이라, 첫 호출 이후로는 프로세스 전역의 `DEFAULT_CONFIG` 자체가 영구 오염되어 이후 "새 cwd"에서도 이전 호출의 값이 새어 나오는 문제가 있었음. 신규 테스트 작성 중 실제로 재현됨 — `readProvidersConfig()`가 항상 `structuredClone(DEFAULT_CONFIG)`를 반환하도록 수정

### 검증 (Verified)

- `npx tsc --noEmit`(루트, 0 errors) · `npm run build`(루트+CLI, 신규 라우트 8개 포함 정상 생성) · `npm run test` 188/188 통과(신규 43개 포함, 회귀 없음) · `npm run lint`(기존 무관 오류만 잔존, 신규 파일 0건)
- **CLI 실 E2E**: 저장소 외부 스크래치 디렉터리에서 `ai provider list/set-key/test`·`ai models`·`ai chat`(provider 미설정 → simulated 폴백, Website Builder와 동일한 기존 메커니즘)·`ai prompt` 전체 라이프사이클(create→list→show→preview→execute)·`ai task list/retry`(명시적 `--provider` 요청 실패 → Failed 기록 → retry로 새 Task 생성, 원본 불변 확인) 전부 실행 확인
- **Dashboard 실 E2E**: 실제 로그인 세션으로 `/api/ai/{chat,providers,usage}`·`/api/prompts/[id]/preview`·`/api/agents/tasks/[id]/retry`·`/developer/{ai,ai/tasks,prompts}`(전부 200)·Dashboard Home HTML에 "Provider Status"/"Token Usage" 위젯 렌더링 확인. 기존에 실제로 존재하던 프롬프트 2건(`lib/data/prompts.json`, 이전 세션 산출물)이 `category` 필드 없이도 정상 로드되어(자동으로 `"General"` 보정) 하위 호환을 확인
- 검증 중 생성된 저장소 루트의 `.runtime/`(CLI가 실제 저장소 cwd로 shell-out될 때 생성됨)·테스트용 인증 계정(`lib/data/users.json`)은 검증 후 삭제(둘 다 `.gitignore` 대상, `git status` 재확인 완료)
- `docs/REPOSITORY_INDEX.md` — `## AI Platform v1`(신규 섹션)·`## Dashboard`·`## CLI Commands`·`## Tests`·`## Remaining TODO`·`## Recommended Next Tasks` 갱신

---

## 2026-07-14 (6)

### 확인 (Verified) — "Website Builder v2 Phase 2" 요청 처리

- 요청받은 7개 카테고리(Multi-page 11종·Design System·Component Generator·SEO·Content Generator·Asset Generator·Deployment)를 `docs/REPOSITORY_INDEX.md`의 `## Website Builder v2` 섹션과 대조한 결과, **전부 2026-07-12에 이미 구현·문서화되어 있음을 확인** — 새로 구현한 기능은 없음. "기존 아키텍처 재사용, 로직 중복 금지, 하위 호환성 유지"라는 요청의 규칙 자체가 이미 완성된 시스템을 재구현하지 말라는 의미로 해석해, 재구현 대신 **저장소 외부 스크래치 디렉터리에서 실제로 `ai website create`를 실행해 처음부터 끝까지 재검증**하는 방향으로 진행
  - 생성된 프로젝트(치과 사이트, `--site-type dental`)에서 `npm install` → `npm run build`(18개 라우트: 11페이지 + `_not-found`+`icon.svg`+`opengraph-image`+`robots.txt`+`sitemap.xml`+API 2개, 전부 정상 생성) → `npm run lint`(경고 0건) 전부 실제 실행해 통과 확인
  - `{{var}}` 형태의 미치환 템플릿 변수가 산출물에 남아있지 않음을 재확인(발견된 `{{` 3건은 전부 JSX 이중 중괄호 — `style={{...}}`, prop 객체, `dangerouslySetInnerHTML={{...}}` — 실제 문제 아님)
  - 이번 세션의 Marketplace v1 작업으로 `packages/cli/src/index.ts`(커맨드 등록부)가 크게 바뀌었음에도 Website Builder 파이프라인(`ai website create`)에 회귀가 없음을 실제 실행으로 확인
  - 검증에 사용한 스크래치 프로젝트는 삭제 완료

### 추가 (Added)

- **Website Builder v2 — Content Generator(`content.ts`) 최초 테스트 커버리지 추가**: 위 감사 과정에서 `packages/cli/src/website/content.ts`(Content Generator, 요청의 5번 항목)에 그동안 테스트가 전혀 없었던 것을 확인하고 신규 작성. 다른 카테고리(Multi-page/Design System/Component Generator/SEO/Asset Generator/Deployment)는 이미 존재하는 산출물(템플릿 파일)이라 별도 단위 테스트보다 위 실제 빌드 검증이 더 적절하다고 판단해 추가하지 않음
  - `tests/website/content.test.ts`(신규, 15개 테스트) — `buildDefaultContent()`가 11개 사이트 타입 전부에서 `SiteContent`의 모든 섹션(features 3·testimonials 2·values 3·services 4·products 3·plans 3·faq 5·blog 3)을 유효하게 채우는지, pricing 강조 플랜이 정확히 1개인지, `generateSiteContent()`가 Provider 미설정 시 `simulated:true` + `buildDefaultContent()`와 동일한 결과로 폴백하는지 검증

### 검증 (Verified)

- `npx tsc --noEmit` 0 errors, `npm run lint` 0 errors(기존 무관 오류 3건만 잔존), `npm run build`(루트, 정상), `npm run test` 145/145 통과(신규 15개 포함, 회귀 없음)
- `docs/REPOSITORY_INDEX.md` — `## Website Builder v2`(감사 결과 기록)·`Content Generator` 하위 섹션(테스트 근거 추가)·`## Tests`(카운트 갱신) 갱신

---

## 2026-07-14 (5)

### 수정 (Fixed)

- **Marketplace v1 — `ai remove`/`ai update`가 한 번도 `ai install`과 맞물려 동작한 적이 없었던 버그 수정**: `install.ts`는 실제로 `<cwd>/agents|workflows|skills/<name>`에 설치하는데, `remove.ts`는 `<projectRoot>/packages/<name>`을 찾고 있었고 `update.ts`는 `<projectRoot>/marketplace/<name>`(평평한 경로, 실제 `publish`가 쓰는 `marketplace/<type>s/<name>`과 다름)을 읽고 있었음. 둘 다 `discoverLocalPackages()`(실제 설치 위치 스캔) + `LocalMarketplaceProvider`(신규 `uninstall()` 메서드) 기반으로 재작성
  - `packages/cli/src/marketplace/providers/{types,local}.ts` — `MarketplaceProvider` 인터페이스에 `uninstall()` 추가, 로컬 구현
  - `packages/cli/src/marketplace/types.ts` — `AMBIGUOUS_PACKAGE` 에러 코드 추가(기존엔 "여러 개 매칭"을 `install.ts` 내부에서 `console.log`+`process.exit`로만 처리해 재사용·테스트 불가능했음)
  - `packages/cli/src/marketplace/manifest.ts` — `validateManifest()`에 패키지 이름 안전 문자 검증(`/^[a-z0-9][a-z0-9-_]*$/i`) 추가. 검증 전에는 이름이 `path.join(root, typeDir, name)`에 그대로 들어가 `../../etc` 같은 경로 조작이 가능했음
  - `packages/cli/src/marketplace/index.ts` — `getInstalledPackages(provider, cwd)` 신규: 설치된 패키지 자체의 `manifest.json`(install()이 통째로 복사하므로 그 자체가 설치 버전 기록)과 마켓플레이스 게시본을 비교해 업데이트 가능 여부 계산. 별도 버전 추적 상태 파일 불필요

### 추가 (Added)

- **Marketplace v1 — 작동하는 패키지 관리 시스템**: CLI 5개 명령(`install`/`remove`/`update`/`search`/`publish`) 전부에 `--json` 모드 추가, 핵심 로직을 `console.log`/`process.exit` 없는 순수 함수로 분리(`resolveInstallEntry`/`installPackage`/`resolveInstalledPackage`/`removePackage`/`updatePackage`/`updateAllPackages`/`publishPackages`) — Vitest로 직접 테스트 가능해짐, CLI presentation과 로직 재사용 양쪽에 동일 함수 사용
  - `packages/cli/src/commands/marketplace.ts`(신규) — `ai marketplace {install,remove,update,search,publish}` 서브커맨드 그룹. `packages/cli/src/commands/website.ts`의 `buildXCommand()` 패턴을 그대로 따름. 기존 flat 명령(`ai install` 등)은 동일 핸들러를 호출하도록 유지(하위 호환, 버그 수정 혜택도 함께 받음). `update`는 이름 생략 시 설치된 패키지+업데이트 가능 여부 목록(list mode), `--all`이면 일괄 갱신
  - `lib/marketplace/registry.ts`(전면 재작성) — 기존 Dashboard v1의 "설치 추적 전용" JSON(`lib/data/marketplace-installed.json`, 폐기)을 걷어내고, `node packages/cli/dist/index.js marketplace ... --json`을 `lib/commandEngine/engine.ts`의 `execute()`로 실행하는 얇은 브리지로 교체(Website Builder 대시보드 연동과 동일 패턴) — 로직 중복 없이 CLI를 그대로 재사용
  - Dashboard 4개 화면: `/developer/marketplace`(Browse, 재작성), `/developer/marketplace/installed`(Installed, 신규), `/developer/marketplace/updates`(Updates, 신규), `/developer/marketplace/[type]/[name]`(Package Details, 신규). `components/developer/marketplace/MarketplaceTabs.tsx`(신규)로 3개 목록 화면 간 탭 공유
  - `app/api/marketplace/{route.ts(재작성),installed/route.ts,publish/route.ts,[type]/[name]/route.ts}`(신규/재작성) — 기존 `[name]/route.ts` 폐기(`[type]/[name]`으로 대체, type 명시 필요)
  - `components/developer/dashboard/MarketplaceWidget.tsx` — Dashboard Home 위젯도 실제 설치 개수·카탈로그 개수를 쓰도록 갱신(기존 추적 JSON과 더 이상 불일치하지 않음)
  - 테스트(신규 49개): `tests/marketplace-cli/{manifest,local-provider,commands}.test.ts`(38개, `packages/cli/src/**/*.ts`를 직접 import, subprocess 미사용 — `tests/workflow/validator.test.ts`와 동일 패턴), `tests/marketplace/{registry,cli-bridge}.test.ts`(11개, `registry.ts`는 `getCatalogSummary()`만 남기고 나머지는 `execute()` mock으로 명령 조합·JSON 파싱·에러 전파 검증)

### 검증 (Verified)

- `npx tsc --noEmit`(루트+CLI 양쪽 0 errors), `npm run lint`(0 errors, 기존 무관 오류 3건만 잔존), `npm run build`(신규 페이지 4개·API 라우트 4개 전부 포함해 정상 생성 확인), `npm run test` 130/130 통과(신규 49개 포함, 회귀 없음)
- **CLI 실 E2E**: 저장소 외부 스크래치 디렉터리에서 `ai marketplace publish/search/install/update/remove --json` 전체 라이프사이클 실행 — 설치된 패키지의 `manifest.json`에 버전이 실제로 기록됨을 확인, 마켓플레이스 버전을 수동으로 올린 뒤 `update`가 최초엔 no-op(`updated:false`)였다가 실제 적용(`from`/`to` 정확히 보고)되는 것까지 확인
- **Dashboard 실 E2E**: 로그인 상태에서 실제 HTTP 요청으로 동일 라이프사이클 재확인(저장소 루트의 `agents/`에 임시 테스트 패키지를 만들어 진행) — publish→search(Browse)→install→Package Details(entry+installed 병합 확인)→PATCH(update, from/to 보고)→DELETE(remove) 전부 정상 동작. 검증에 사용한 `agents/e2e-dashboard-test/`(git 미추적 확인 후 삭제)·`marketplace/index.json`·`marketplace/agents/e2e-dashboard-test/`(둘 다 `git ls-files`로 미추적 확인 후 삭제)·인증 테스트 계정(`lib/data/{users,sessions}.json`)은 검증 후 전부 삭제, 기존 실 데이터(`lib/data/projects.json` 등)는 무변경 보존
- `docs/REPOSITORY_INDEX.md` — `## Marketplace`(✅로 전환)·`## Dashboard`·`## API Routes`·`## Tests`·`## Remaining TODO`·`## Recommended Next Tasks` 갱신

---

## 2026-07-14 (3)

### 추가 (Added)

- **Dashboard v1 — AI Business OS 운영 통제 센터**: `/developer` 하위를 10개 모듈(Dashboard Home·Project Manager·AI Workspace·Website Builder·Workflow Center·GitHub·Marketplace·Settings·Logs·Health)로 구성된 실제 대시보드로 전환. 기존 컴포넌트(`Card`/`Badge`/`StatusMessage`/`PageHeader`/`DeveloperNav`)와 API를 최대한 재사용하고, `Authentication`(전날 구현)의 `/developer/**` 보호 범위 안에 그대로 포함됨(별도 `proxy.ts` 변경 불필요)
  - **Dashboard Home**(`app/developer/page.tsx` 재작성) — Projects·Running AI Tasks·Active Workflows·Marketplace Packages·Recent Activity·System Health 6개 위젯(`components/developer/dashboard/*Widget.tsx`, 신규). 전부 기존 API(`/api/projects`·`/api/agents/tasks`·`/api/workflows/runs`·`/api/marketplace`·`/api/logs`·`/api/health`)를 그대로 소비, 신규 백엔드 로직 없음
  - **Project Manager** — `lib/projects/registry.ts`에 `deleteProject()` 추가(+ 기존 함수들에 테스트용 `baseDir?` 파라미터 추가), `DELETE /api/projects/[id]`(신규), `app/projects/page.tsx`에 Delete 버튼
  - **AI Workspace**(`app/developer/ai/page.tsx` 재작성) — 기존에 하드코딩된 가짜 Ollama/ChatGPT 상태를 실데이터로 교체. `lib/providers/status.ts`(신규): Claude Code/Cursor는 기존 `lib/agents/registry.ts`의 `isAvailable()` 재사용, Local AI(Ollama)는 실제 `fetch(".../api/tags")` 연결 확인, OpenAI/Gemini는 API 키 env var 존재 여부로 "Configured" 판단(`packages/cli`의 `ProviderManager.configured`와 동일 의미론, 해당 패키지는 import하지 않음 — 새 의존성 없음). `GET /api/providers`(신규)
  - **Website Builder**(`app/developer/websites/page.tsx`, 신규) — `lib/websites/{types,registry}.ts`(신규, `lib/data/websites.json`), `GET/POST /api/websites`(신규). `ai website create` CLI를 `lib/commandEngine/engine.ts`의 `execute()`로 실제 child process 실행(새 npm 의존성 없이 `node packages/cli/dist/index.js ...` 직접 호출). 결과를 `lib/websites/registry.ts`에 이력으로 기록
  - **Workflow Center**(`app/developer/workflows/page.tsx`, 신규) — 신규 백엔드 없음. 기존 `/api/workflows`·`/api/workflows/runs*`(run/pause/resume/cancel/retry)를 그대로 소비하는 UI만 추가
  - **Marketplace**(`app/developer/marketplace/page.tsx`, 신규) — `lib/marketplace/registry.ts`(신규): 저장소 루트의 실제 `marketplace/manifest.json`을 읽어 카탈로그 요약을 제공하고, 설치 추적은 별도 `lib/data/marketplace-installed.json`에 기록. `packages/cli/src/marketplace/*`(원격 remove/update의 디렉터리 규칙 불일치 버그 있음, 확인됨)는 재사용하지 않고 새 fs-JSON 레지스트리로 구현. `GET/POST/DELETE /api/marketplace*`(신규)
  - **Settings**(`app/developer/settings/page.tsx` 확장) — Profile·Authentication 카드 신규(`useAuth()` 재사용), 기존 AI 카드에 `/api/providers` 요약 링크 추가(로직 재사용, 중복 없음)
  - **Logs**(`app/developer/logs/page.tsx` 확장) — 기존 Terminal/Git/AI/System 4개 필터에 cross-cutting "Errors" 필터 추가(백엔드 변경 없음)
  - **Health**(`app/developer/health/page.tsx`, 신규) — `lib/health/checks.ts`(신규): Git Status는 기존 `lib/commandEngine/commands.ts`의 `git:status` 카탈로그 재사용(신규 `dev:coverage` 카탈로그 항목도 추가), Disk Usage는 Node 내장 `fs.statfsSync`(신규 의존성 없음). Build/Tests/Coverage는 수동 "Run Now" 버튼으로 실제 `npm run build`/`test`/`coverage` 실행 후 `lib/data/health-checks.json`에 캐시(페이지 로드 시 자동 실행 안 함). `vitest.config.ts`의 `coverage.reporter`에 `"json-summary"` 추가해 실제 커버리지 %를 파싱. `GET /api/health`, `POST /api/health/run`(신규)
  - **GitHub** — 변경 없음(기존 구현이 요구사항을 이미 충족)
  - `components/developer/DeveloperNav.tsx` — Dashboard·Workflow Center·Website Builder·Marketplace·Health 5개 항목 추가(기존 8개 → 13개), AI 항목명을 "AI Workspace"로 변경
  - 테스트(신규, 27개): `tests/{projects,providers,websites,marketplace,health}/*.test.ts` — 전부 `fs.mkdtempSync` 임시 디렉터리 격리 또는 순수 함수 검증. 실제 `npm run build`/`test`나 CLI 서브프로세스 실행은 유닛 테스트로 만들지 않음(느림·재귀 위험)

### 검증 (Verified)

- `npx tsc --noEmit` 0 errors, `npm run lint` 0 errors(기존 broken gitlink 관련 무관 오류 3건만 잔존), `npm run build`(55개 라우트 정상 생성), `npm run test` 88/88 통과(Authentication 26개 포함, 회귀 없음)
- 실행 중인 dev 서버에 curl로 End-to-End 확인: 비로그인 시 `/developer/workflows` 등 신규 페이지도 `/login`으로 정상 리다이렉트, 로그인 후 신규 페이지 9개 전부 200
- `/api/providers`가 실제 상태를 반환함을 확인(Claude Code/Cursor Installed, Ollama Unreachable(미실행), OpenAI/Gemini Not Configured(env var 없음)) — 가짜 데이터 없음
- `/api/health`가 실제 `git status` 출력(현재 변경 파일 목록)을 반환함을 확인
- Marketplace install/remove 왕복 확인(`POST`/`DELETE /api/marketplace/[name]`)
- **Website Builder 실 E2E**: `POST /api/websites`로 실제 `ai website create` 실행 → 8단계 Planning 파이프라인 로그 확인 → `.generated-websites/e2e-test-site/`에 완전한 Next.js 프로젝트(app/components/lib/package.json 등) 생성 확인, `.gitignore`(`/.generated-websites/` 신규 추가) 정상 적용 확인. 검증에 사용한 출력 폴더는 삭제 완료
- 테스트에 사용한 계정·세션·설치 추적·웹사이트 이력 데이터(`lib/data/{users,sessions,marketplace-installed,websites,health-checks}.json`)는 검증 후 삭제 완료. **단, 기존 실 데이터인 `lib/data/projects.json`은 삭제하지 않고 보존**(에이전트 자동화 정책상 세션에서 생성하지 않은 파일은 삭제 금지 확인됨)
- ~~정리하지 못한 산출물~~ — **후속 정리 완료(아래 2026-07-14 (4) 참고)**
- `docs/REPOSITORY_INDEX.md` — `## Dashboard`·`## Marketplace`·`## Website Builder v2`·`## API Routes`·`## Tests`·`## Remaining TODO`·`## Recommended Next Tasks` 갱신

---

## 2026-07-14 (4)

### 수정 (Fixed)

- **Dashboard v1 E2E 검증 산출물 정리** (`2026-07-14 (3)`에서 미해결로 남겼던 항목): 사용자가 세 산출물 각각의 분류 기준을 직접 지정 — (1) `agents/` 하위 미추적 8개 디렉터리는 이번 E2E 실행분만 삭제, git으로 이미 추적 중인 기존 `agents/*.md` 10개 파일은 무변경 보존, (2) `workflows/website-builder/`는 E2E 생성 샘플로 확인되어 삭제(CLI가 다음 `ai website create` 실행 시 필요하면 자동 재생성), (3) `.runtime/`은 내용 확인 결과 agent memory/history·workflow 실행 로그 등 순수 캐시성 데이터로 확인되어 삭제 + `.gitignore`에 `/.runtime/` 추가
  - `git ls-files agents/`로 사전 확인 후 미추적 8개 디렉터리(`agents/{business-analyst,component-generator,page-generator,project-generator,qa,seo-generator,site-planner,ui-designer}/`, 총 64개 파일)만 삭제
  - `workflows/`(git 추적 파일 0개 확인) 전체 삭제 — `workflows/website-builder/{manifest.json,README.md,workflow.json,steps/README.md}`
  - `.runtime/`(git 추적 파일 0개, 내용 전수 확인) 전체 삭제 — `.runtime/config/providers.json`(플레이스홀더 기본 설정), `.runtime/history/*.json`(8개), `.runtime/memory/*.json`(8개), `.runtime/workflow/history.json`, `.runtime/workflow/logs/website-builder.log`
  - `.gitignore`에 `/.runtime/` 추가(재발 방지)

### 검증 (Verified)

- 삭제 전 `git ls-files agents/ workflows/ .runtime/`로 세 경로 모두 삭제 대상에 git 추적 파일이 없음을 확인(기존 `agents/*.md` 10개는 별도 경로라 영향 없음)
- 삭제 후 `find agents -maxdepth 1`로 기존 10개 파일(`README.md`·`ai-engineer.md`·`backend-engineer.md`·`business-analyst.md`·`devops-engineer.md`·`frontend-engineer.md`·`product-manager.md`·`qa-engineer.md`·`solution-architect.md`·`technical-writer.md`)이 그대로 남아있음을 확인
- `npx tsc --noEmit`(0 errors), `npm run test`(88/88 통과) 재확인 — 정리 작업이 코드에 영향 없음을 확인
- `docs/REPOSITORY_INDEX.md`의 `## Remaining TODO`·`## Recommended Next Tasks`에서 해당 항목을 해결됨으로 갱신

---

## 2026-07-14 (2)

### 수정 (Fixed)

- **`apps/cnbiz-web` 빌드 실패(`npm run build`·`npx tsc --noEmit`) 수정**: Authentication 로직·`packages/cli`는 변경하지 않고, 서로 다른 두 가지 원인을 각각 최소 설정 변경으로 수정
  1. **루트 `tsc`/`next build`가 `AI-Web-Master/`(`docs/REPOSITORY_INDEX.md`의 Remaining TODO에 이미 기록되어 있던, `.gitmodules` 없는 broken gitlink·커밋 `b954508`) 내부의 `apps/cnbiz-web` 복제본까지 타입체크하던 문제**: 루트 `tsconfig.json`의 `exclude`(`"apps"`,`"packages"`,`"tests"`)가 최상위 경로만 매칭하는 비재귀 패턴이라 `AI-Web-Master/apps/**` 같은 중첩 경로가 걸러지지 않고, 우연히 이름이 같은 루트 v1 레거시 컴포넌트(default export)와 충돌해 `TS2614`/`TS2307`이 발생했음. `apps/cnbiz-web` 자체 소스는 처음부터 정상이었음(격리된 자체 빌드로 확인)
     - `tsconfig.json` — `exclude`를 `"**/apps/**"`·`"**/packages/**"`·`"**/tests/**"`·`"**/node_modules/**"` 재귀 패턴으로 교체
  2. **`apps/cnbiz-web` 자체 빌드가 루트 `proxy.ts`(전날 Authentication 작업에서 신규 추가)를 자신의 것으로 오인하던 문제**: npm workspaces에서 `next`가 루트에만 호이스팅되어 있어 Turbopack이 `apps/cnbiz-web`의 프로젝트 루트를 최상위 lockfile 기준으로 자동 감지 → 자체 `proxy.ts`가 없으면 루트 파일로 폴백하며 `@/lib/auth/middleware`를 자신의 경로 별칭으로 잘못 해석해 `Module not found` 발생. `turbopack.root`를 자기 자신으로 좁히는 방법은 호이스팅된 `next` 패키지 자체를 못 찾게 만들어 폐기
     - `apps/cnbiz-web/proxy.ts`(신규, no-op passthrough) — Next.js가 자기 자신에 가장 가까운 파일을 우선 사용하도록 만들어 루트 파일로의 폴백을 차단
  - 부수적으로 `.next/`(루트, gitignore 대상 빌드 캐시)에서 이전 세션 강제 종료로 손상된 `dev/types/routes.d.ts`를 발견해 삭제 후 재생성(소스 변경 아님)

### 검증 (Verified)

- `npx tsc --noEmit`(루트) 0 errors, `npm run build`(루트) 46개 라우트 정상 생성 및 `Proxy (Middleware)` 정상 표시
- `apps/cnbiz-web`의 `npm run build` 9개 라우트 정상 생성(이전에는 위 2번 문제로 실패)
- `npm run test` 62/62 통과(Authentication 26개 포함, 무변경 확인)
- `npm run lint`는 이번 작업 범위(build/tsc) 밖 — `AI-Web-Master/`(동일 gitlink) 내부 파일에서 나는 기존 lint 오류 3건은 `eslint.config.mjs`의 동일한 비재귀 ignore 패턴 버그로 인해 그대로 남음(수정하지 않음, `docs/REPOSITORY_INDEX.md`의 Remaining TODO/Recommended Next Tasks에 후속 과제로 기록)
- `git status` 확인 결과 변경 파일은 `tsconfig.json`(수정)·`apps/cnbiz-web/proxy.ts`(신규)뿐, Authentication 관련 파일(`lib/auth/**`·`app/api/auth/**`·`proxy.ts`(루트) 등)은 무변경
- `docs/REPOSITORY_INDEX.md` — `## Build Status` 섹션 신설(✅), `## Remaining TODO`·`## Recommended Next Tasks`에 Authentication 항목 갱신 및 `eslint.config.mjs` 후속 과제 추가

---

## 2026-07-14

### 추가 (Added)

- **Authentication — Development OS(`/developer/**`, `/projects/**`) 세션 인증 구현**: `docs/REPOSITORY_INDEX.md`에 ❌로 표시되어 있던 인증 기능을 이메일/비밀번호 + 서버 측 세션으로 구현. 새 npm 패키지·새 `.env` 변수 없이 Node 내장 `crypto`(`scryptSync` 비밀번호 해시, `randomBytes` 세션 토큰)만 사용
  - `lib/auth/{types,password,users,session,auth,middleware}.ts`(신규) — `users.ts`/`session.ts`는 `lib/workspaces/registry.ts`와 동일한 fs-JSON 패턴(`lib/data/{users,sessions}.json`, 기존에 이미 `.gitignore` 처리됨). `auth.ts`는 provider-agnostic하게 설계되어(`createSession()`을 password 없이도 호출 가능) 향후 OAuth 추가 시 재사용 가능
  - `proxy.ts`(저장소 루트, 신규) — Next.js 16에서 `middleware.ts`가 `proxy.ts`로 이름이 바뀐 것을 확인하고(`node_modules/next/dist/docs/.../proxy.md`) 그에 맞게 구현. `/developer/:path*`·`/projects/:path*`·`/login`에 대해 `lib/auth/middleware.ts`의 `resolveSessionUser()`를 호출해 리다이렉트 처리(Proxy는 Node.js 런타임이 기본이라 세션 조회에 쓰는 `fs` 호출이 그대로 동작함)
  - `app/api/auth/{login,logout,me}/route.ts`(신규)
  - `lib/auth/AuthContext.tsx`(신규, client) — `app/layout.tsx`에 `AuthProvider`로 전역 연결(기존 `WorkspaceStoreProvider`와 동일한 자리)
  - `components/auth/AuthBar.tsx`(신규) — 사용자 이메일 + 로그아웃 버튼, `app/developer/layout.tsx`·`app/projects/layout.tsx`에 배치
  - `app/login/page.tsx` — 기존에는 `onSubmit`이 `preventDefault()`만 호출하는 정적 폼이었던 것을 `POST /api/auth/login` 실제 연결. `?redirect=` 파라미터로 로그인 후 원래 가려던 경로로 복귀
  - `scripts/create-auth-user.cjs`(신규) — 최초 계정 생성용 독립 CommonJS 스크립트(`node scripts/create-auth-user.cjs <email> <password>`). 이번 범위에 회원가입 API는 포함되지 않아(요청 범위 밖) 계정 생성은 이 스크립트로만 가능
  - `tests/auth/{password,users,session,auth,middleware}.test.ts`(신규, 26개 테스트) — `fs.mkdtempSync` 임시 디렉터리로 격리, 기존 `tests/agents/registry.test.ts`와 동일한 단위 테스트 스타일

### 범위 결정 (Scope decisions)

- 요청된 `/dashboard`·`/workspace/*`·`/settings/*`는 이 저장소에 실존하지 않아, 실제 내부 Dashboard인 `/developer/**` + `/projects/**` 전체를 보호 대상으로 매핑(사용자 확인 완료)
- `/api/workspaces`·`/api/terminal`·`/api/devserver` 등 다른 내부 API는 이번 범위에서 의도적으로 미보호 — `packages/cli`(`ai devmode` 등)가 브라우저 세션 없이 이 API들을 직접 HTTP로 호출하므로 쿠키 게이팅 시 CLI 연동이 깨짐. 후속 과제로 남김(누락 아님)
- 회원가입(signup) 백엔드는 요청 범위 밖 — `/signup` 페이지는 기존과 동일하게 정적 폼 상태 유지

### 검증 (Verified)

- `npm run test` — 신규 26개 포함 전체 통과
- 변경/신규 파일 대상 `npx eslint` 0 errors(`app/login/page.tsx`·`lib/auth/AuthContext.tsx`에서 발견된 `react-hooks/set-state-in-effect`는 기존 `lib/store/workspace-store.tsx`와 동일한 `queueMicrotask` 패턴으로 해결)
- `npx tsc --noEmit`·`npm run build`는 `apps/cnbiz-web`·저장소 내 중복 `AI-Web-Master/` 디렉터리에서 기인한 기존(이번 변경 이전부터 존재, `git stash`로 재현 확인) 타입 오류로 실패 — 이번 Authentication 변경과 무관함을 확인. Turbopack 컴파일 자체(신규 `proxy.ts`·`app/api/auth/*` 포함)는 오류 없이 성공
- 실행 중인 dev 서버에 curl로 End-to-End 확인: 비로그인 `/developer` → `/login?redirect=/developer`(307), `/api/auth/me`(401), 로그인 실패(401, 존재하지 않는 이메일과 동일한 오류 메시지로 사용자 목록 노출 방지), 로그인 성공(200 + `Set-Cookie: ai_session; HttpOnly`), 로그인 상태에서 `/developer`·`/projects`(200), 로그인 상태에서 `/login` 방문 시 `/developer`로 리다이렉트(307), 로그아웃 후 `/developer` 재방문 시 다시 `/login`으로 리다이렉트(세션이 서버에서 실제로 삭제되었음을 확인, 쿠키만 지운 게 아님), 공개 페이지(`/`·`/about`·`/login`)는 비로그인 상태에서도 200, `/api/devserver/status`는 비로그인 상태에서도 200(CLI 호환성 확인). 테스트에 사용한 계정·세션 데이터(`lib/data/{users,sessions}.json`)는 검증 후 삭제 완료
- `docs/REPOSITORY_INDEX.md`의 `## Authentication` 섹션을 ❌ → ✅로 갱신, `## API Routes`에 3개 라우트 추가 반영

## 2026-07-12

### 추가 (Added)

- **AI Business OS CLI — Website Builder v2 (`ai website create`)**: 기존에는 홈페이지 1개(정적 Hero 섹션)만 생성하던 `ai website create`를 프로덕션급 Next.js 사이트 생성기로 확장
  - `--site-type <type>`(신규) — website·landing·portfolio·corporate·agency·dental·hospital·restaurant·shopping·blog·education 11종 지원(`packages/cli/src/website/types.ts`). 타입마다 색상 팔레트(Primary/Secondary/Accent)와 콘텐츠 어휘(feature/service 제목 등)가 다르게 적용됨. 목록에 없는 값은 경고 후 "website"(범용)로 폴백
  - **페이지 11종 고정 생성**(사이트 타입과 무관하게 항상 전체 생성): Home·About·Services·Products·Pricing·FAQ·Blog·Contact·Privacy·Terms·404
  - **Content Engine**(`packages/cli/src/website/content.ts`, 신규) — Provider Layer를 재사용해 페이지별 카피(헤드라인·기능·후기·플랜·FAQ·블로그 요약 등)를 생성. Provider 미설정/실패 시에도 결정론적 기본 콘텐츠로 항상 유효한 프로젝트가 생성되도록 폴백(AI 응답은 JSON 파싱 실패 시에도 예외 없이 기본값 유지)
  - **디자인 시스템**: `styles/tokens.ts`(원시 토큰)·`styles/theme.ts`(시맨틱 테마)·`styles/theme.css`(Tailwind 4 `@theme` 매핑, `packages/design-system/theme.css`와 동일한 컨벤션)
  - **재사용 컴포넌트 12종**: Header·Navbar·Footer·Hero·Features·CTA·Testimonials·Pricing·FAQ·ContactForm·Newsletter·JsonLd(+ 공용 Container)
  - **SEO**: `app/robots.ts`·`app/sitemap.ts`(11개 라우트)·`app/opengraph-image.tsx`(next/og 동적 소셜 이미지)·`app/icon.svg`·`public/manifest.json`·페이지별 Metadata·Organization JSON-LD
  - **자산**: `public/logo.svg`·`app/icon.svg`(브랜드 이니셜 기반)·`public/images/placeholder-{wide,square,portrait}.svg`
  - **배포 파일**: `.env.example`(`NEXT_PUBLIC_SITE_URL` 등)·`vercel.json`·확장된 `README.md`
  - **API 라우트**: `app/api/contact`·`app/api/newsletter` — 서버 측 유효성 검사 + honeypot, 이메일 제공자 미연동 시 콘솔 로그로 폴백
  - **재사용 원칙 준수**: 신규 실행 로직을 추가하지 않고 기존 Generator(`generateFromTemplate`)·Workflow Engine(8단계 Planning 파이프라인, 변경 없이 유지)·Prompt Engine·Tool System을 그대로 재사용. `providers/manager.ts`에 `ProviderManager.complete()` 헬퍼를 신설해 `runtime/executor.ts`(Agent Runtime)와 Content Engine이 provider 호출·시뮬레이션 폴백 로직을 공유하도록 리팩터링(중복 제거)

### 변경 (Changed)

- `packages/cli/tsconfig.json` — `src/templates/**`를 `exclude`에 추가. 템플릿 파일은 `{{var}}` 플레이스홀더를 포함한 산출물 소스(빌드 시 `dist/templates`로 그대로 복사, `tsc` 대상 아님)인데 `.ts` 확장자 신규 템플릿 파일(`lib/content.ts`·`lib/site-config.ts`)이 CLI 자체 컴파일에 포함되어 실제 컴파일 오류가 발생한 것을 확인하고 수정
- `generators/template.ts` — 템플릿 변수 치환 대상 확장자에 `.svg` 추가(로고·아이콘·placeholder 이미지에 브랜드 색상·이니셜을 주입하기 위함)

### 검증 (Verified)

- `packages/cli` `npx tsc --noEmit` 통과(신규 템플릿 제외 설정 이후)
- `ai website create --site-type dental ...`로 실제 프로젝트 생성 → 생성된 42개 파일 전수 확인, 미치환 `{{var}}` 잔존 없음(정상적인 JSX 이중 중괄호만 존재) 확인
- 생성된 프로젝트에서 `npm install`(실패 없음) → `npm run build`(Next.js 16.2.9, 11개 페이지 + `/api/contact`·`/api/newsletter` + `robots.txt`·`sitemap.xml`·`opengraph-image`·`icon.svg` 전부 정상 빌드) → `npm run lint`(경고 없음) → `npm run start` 후 전체 라우트(홈·About·Services·Products·Pricing·FAQ·Blog·Contact·Privacy·Terms·404·robots.txt·sitemap.xml·manifest.json·icon.svg) curl로 200/404 정상 확인, `/api/contact`·`/api/newsletter` 실제 POST 응답 확인, 치과(dental) 팔레트(`#0ea5e9`)가 `manifest.json`의 `theme_color`에 정확히 반영됨을 확인
- `--site-type`에 목록에 없는 값을 준 경우 경고 메시지와 함께 "website"(범용, `#2563eb`) 팔레트로 정상 폴백됨을 별도로 확인
- 검증에 사용한 스크래치 프로젝트 2개·프로세스는 모두 삭제·종료 완료(`git status` 결과 `packages/cli/dist`는 `.gitignore` 대상으로 정상 제외됨을 확인)

---

## 2026-07-10

### 추가 (Added)

- **구조 리팩터링 — 가이드 노트 및 로드맵 반영**: `agents/README.md`·`prompts/README.md`·`memory/README.md`·`orchestration/README.md` 신규 작성 — 각 디렉터리를 의도적으로 비워두었음을 알리고 정식 문서 위치(`docs/05_AI/`·`docs/09_WORK_HISTORY/`)를 안내
- `docs/01_PMO/PROJECT_ROADMAP.md`에 **Phase 5: AI Business OS Productization (Planned)** 신설. `marketplace/`·`mcp/`·`examples/`·`docs/getting-started.md`·`docs/installation.md`·`docs/faq.md`를 "중복 문서"가 아닌 "별도 계획된 제품 인프라"로 재분류(오너: Human Lead 최종 승인, 세부 담당 추후 지정), 폴더·파일은 유지

### 변경 (Changed)

- `docs/README.md` — 빈 파일이었던 것을 `docs/00_COMPANY/DOCUMENT_INDEX.md`로 안내하는 경량 인덱스로 교체

### 삭제 (Removed)

- 오늘(2026-07-10) 스캐폴딩 과정에서 생성된 **0바이트 중복 파일 33개** 삭제, 디렉터리 자체는 삭제하지 않음
  - `agents/*.md`(10) — `skills/experts/*`(실 콘텐츠)와 이름 중복
  - `prompts/*.md`(7) — `docs/05_AI/PROMPTS.md`(실 콘텐츠)와 개념 중복
  - `orchestration/*.md`(5) — `docs/05_AI/WORKFLOW.md`(실 콘텐츠)와 개념 중복
  - `memory/*.md`(6) — `docs/09_WORK_HISTORY/*`(실 콘텐츠, 운영 중)와 개념 중복
  - 루트 `CHANGELOG.md`·`ROADMAP.md`(2) — `docs/01_PMO/{CHANGELOG,PROJECT_ROADMAP}.md`(실 콘텐츠)와 이름 중복
  - `docs/architecture.md`·`docs/roadmap.md`·`docs/release-notes.md`(3) — `docs/02_DEVELOPMENT/ARCHITECTURE.md`·`docs/01_PMO/PROJECT_ROADMAP.md`·`docs/01_PMO/CHANGELOG.md`(실 콘텐츠)와 이름·개념 중복

### 검증 (Verified)

- 삭제 대상 33개 파일 전부 삭제 직전 0바이트 상태 재확인, 삭제 후 `docs/05_AI/**`·`docs/09_WORK_HISTORY/**`·`skills/**`·`docs/01_PMO/CHANGELOG.md`·`docs/02_DEVELOPMENT/ARCHITECTURE.md` 등 실 콘텐츠 문서는 전부 무변경 확인
- 최상위 디렉터리(`skills`·`agents`·`prompts`·`memory`·`orchestration`·`app`·`packages`·`components`·`docs`·`examples`·`cli`·`mcp`·`marketplace`·`.github`·`scripts`) 전수 Role Matrix 검토 완료. 루트 `cli/`(4개 파일, 0바이트)는 `packages/cli`(실제 구현된 CLI)와 여전히 중복으로 확인되어 삭제 후보로 남음(미실행, 승인 대기). `skills/` 내 카테고리 인덱스 stub 14개도 미해결로 남음(미실행, 승인 대기)
- `scripts/create-*.ps1`·`scripts/init-ai-business-os.ps1`(10개)이 전부 0바이트임을 확인 — `skills/` 실 콘텐츠는 이 스크립트들이 아닌 별도 경로로 작성된 것으로 추정(재현성 격차, 별도 후속 조치 필요)
- `git status`로 모든 변경(삭제 33건·신규 4건·수정 2건)이 미스테이징 상태임을 확인 — 커밋·푸시는 미실행(사용자 승인 대기)

---

## 2026-07-09 (16)

### 수정 (Fixed)

- **AI Business OS CLI — `ai devmode`의 dev 서버 포트 자동 감지 실패 수정**: 실제 재현 결과 두 가지 원인이 함께 있었음
  1. Windows에서 `spawn("powershell.exe", [...], { detached: true, stdio: "ignore" })`로 새 터미널 창을 직접 띄우면, 새 프로세스가 콘솔을 제대로 할당받지 못해 명령을 한 줄도 실행하지 못한 채 exit code 0으로 즉시 종료됨(실제로 stdout/stderr을 캡처해 재현 확인). 즉 새 터미널 창 자체가 뜨지 않아 `npm run dev`가 시작되지 않았음
  2. 콘솔이 정상 할당되어도, Windows PowerShell의 `Tee-Object -FilePath`가 기본적으로 UTF-16LE(BOM `FF FE`)로 로그 파일을 쓰는데 CLI는 이를 `"utf-8"`로 읽고 있어 포트 정규식이 매칭되지 않았음
  - `packages/cli/src/lib/devServer.js` — Windows 실행 방식을 `cmd.exe`의 `start "제목" powershell.exe -NoExit -Command "..."`(`shell: true`)로 교체해 콘솔이 정상 할당되도록 수정. 로그 파일 읽기를 BOM 유무로 인코딩(UTF-16LE/UTF-8)을 판별하는 `readLogFile()` 헬퍼로 교체

### 추가 (Added)

- **AI Business OS CLI ↔ Development OS — Dev Server 상태 공유**: `ai devmode`(CLI)가 시작한 dev 서버와 Development OS의 Dev Server Manager(`/developer` 카드)가 서로 다른 프로세스의 인메모리 상태만 사용해, CLI로 실제 서버를 띄워도 화면에는 항상 Stopped로 표시되던 문제 수정. 워크스페이스 경로 기준 `<workspacePath>/lib/data/devservers.json` 공유 상태 파일을 도입해 두 프로세스가 동일한 Status/PID/Port를 보도록 함
  - `lib/devserver/manager.ts` — `getDevServerStatus()`/`isDevServerRunning()`/`startDevServer()`/`stopDevServer()`가 인메모리에 없으면 공유 상태 파일을 확인하도록 확장. 기록된 PID가 실제로 살아있는지(`process.kill(pid, 0)`) 검증해 죽은 프로세스가 남긴 stale한 "running" 상태는 자동으로 정리
  - `packages/cli/src/lib/devServer.js` — 포트 감지 시 `netstat`으로 실제 리스닝 중인 프로세스의 PID를 찾아 동일한 스키마로 상태 파일에 기록

### 검증 (Verified)

- CLI의 `startDevServer("D:/ai-web-master")`를 실제로 실행 → 새 터미널 창에서 `npm run dev` 정상 기동, 포트 3000 정상 감지, `lib/data/devservers.json`에 `{pid, port:3000, status:"running"}` 정상 기록 확인
- 그 상태로 뜬 실제 Next.js 서버의 `/api/devserver/status` API(카드가 호출하는 것과 동일)를 직접 조회 → `{"running":true,"status":"running","pid":...,"port":3000}` 정상 응답 확인, `netstat`으로 해당 PID가 실제 리스닝 프로세스와 일치함을 재확인
- Playwright로 실제 브라우저에서 `http://localhost:3000/developer` 접속 → "🖥️ Development Server" 카드에 **Status: Running / Port: 3000 / PID: (실제 PID) / URL: http://localhost:3000** 정상 표시 확인
- 테스트에 사용한 dev 서버·프로세스·상태 파일은 모두 종료·삭제 완료(`git status` 확인 결과 의도한 수정 파일만 존재)

---

## 2026-07-09 (15)

### 변경 (Changed)

- **AI Business OS CLI — 메뉴 런처를 State 기반 구조(SessionManager)로 재구성**: 기존에는 메인 메뉴 루프(`menu/index.js`)가 항목을 실행하다가 화면 전환이 필요한 기능(개발 시작·프로젝트 관리·Git 관리·설정)마다 그 함수 내부에서 또 자기만의 while 루프를 만들어 화면을 그리는 구조였다(루프 안에 루프가 중첩, 화면 전환 = 함수를 다시 호출). 이를 단일 루프 + State 전이 구조로 재구성해 화면 전환 로직을 한곳(`SessionManager.run()`)으로 모음
  - `packages/cli/src/session/SessionManager.js`(신규) — 세션 전체를 관리하는 상태 기계. `run()`의 while 루프가 매 반복마다 현재 `this.state`에 해당하는 State 모듈의 `step()`을 한 번만 호출하고, `step()`이 반환한 다음 state 이름으로 `this.state`를 갱신. 기존 메뉴 루프의 안전망(uncaughtException/unhandledRejection 캡처, 종료 시 `process.exit(0)`)을 그대로 유지
  - `packages/cli/src/session/ui.js`(신규) — `BOX_WIDTH`/`DIVIDER`/`THIN_DIVIDER` 등 화면 그리기 상수를 공용화(기존 `menu/index.js`에만 있던 것을 여러 State가 공유)
  - `packages/cli/src/session/states/{mainMenuState,developmentOSState,projectState,gitState,settingsState}.js`(신규) — 5개 화면을 각각 독립된 State 모듈로 분리. `mainMenuState`는 `menu.json`의 각 항목이 `action`(1회성 함수, 기존과 동일)인지 `state`(화면 전환)인지 구분해 처리하도록 검증 로직 확장. `developmentOSState`는 `devmode()`가 반환하는 컨텍스트(project·workspacePath·port)를 `session.context`에 저장해 같은 화면에 머무는 동안 `devmode()`를 재실행하지 않고, "브라우저 다시 열기"·"Git 상태 새로고침" 하위 메뉴 제공
  - `packages/cli/src/commands/menu/index.js` — `SessionManager`를 생성·실행하는 얇은 어댑터로 축소(223줄 → 9줄). `packages/cli/src/commands/menu/actions.js` — 화면 전환이 필요 없는 1회성 액션(설치/업데이트·환경 점검·UI Explorer·Claude Code·ChatGPT) 5개만 남기고 나머지(개발 시작·프로젝트 관리·Git 관리·설정)는 State로 이전
  - `packages/cli/src/config/menu.json` — 화면 전환 항목은 `"action"` 대신 `"state"` 필드로 선언(예: `{"state": "developmentOS"}`)
  - `packages/cli/src/commands/devmode.js` — `devmode()`가 열던 페이지를 Live Preview(`/`)에서 Development OS 화면(`/developer`)으로 변경하고, 함수 종료 시 `{ project, workspacePath, port }` 컨텍스트를 반환하도록 변경(기존엔 반환값 없음) — `developmentOSState`가 이 값으로 재실행 없이 하위 메뉴를 그릴 수 있도록 함

### 검증 (Verified)

- `packages/cli` 전체 JS 파일(`src/`, `bin/`) `node --check` 구문 검증 통과
- 실사용자 레지스트리·현재 저장소를 건드리지 않도록 `USERPROFILE`을 스크래치 홈으로, cwd를 스크래치 Git 저장소로 완전히 격리한 환경에서 실제 타이핑을 지연 시뮬레이션(입력 사이 600ms 지연)한 자동화 테스트로 State 전이 전 구간 확인: 메인 메뉴 → `3`(프로젝트 관리, 등록된 프로젝트 목록 표시) → `0`(메인 메뉴로 복귀) → `8`(Git 관리) → `1`(상태 확인 — `Branch: master`, `Status: clean` 실제 조회값 정상 표시) → `0`(메인 메뉴로 복귀) → `0`(종료, "[menu] 종료합니다." 출력과 함께 정상 종료 코드 0)
- 화면 전환이 함수 재호출이 아닌 State 반환으로만 이뤄짐을 확인(Git 관리 화면에 상태 확인 후에도 동일 State에 머무르며 하위 메뉴가 유지되고, `0` 입력 시에만 메인 메뉴 State로 실제 전이됨)
- 개발 시작(`developmentOS`)·설정(`settings`) State 자체 상세 시나리오는 이번 회차에서 반복 검증하지 않음 — 기반 로직(`devmode()`, Git 상태 조회, 프로젝트 목록)은 기존에 이미 여러 차례 검증된 함수를 그대로 재사용하며, 이번 변경은 그 호출 방식(루프 재귀 → State 전이)만 바꾼 것이라 프로젝트 관리·Git 관리 State 검증으로 State 전이 메커니즘 자체의 정상 동작을 확인했다고 판단(Testing Policy: 통합 테스트 1회 원칙, 동일 유형 재검증 지양)
- 테스트에 사용한 스크래치 Git 저장소·홈 디렉터리는 모두 삭제 완료

### 변경 (Changed)

- **Development OS — Dev Server Manager 안정화**: 신규 기능 추가 없이 기존 Start/Stop/Restart/Status를 안정화. 상태를 4단계(Starting/Running/Stopped/Error)로 세분화하고, 포트를 실행 로그에서 실제로 추출하며, 화면 정보 표시를 정리
  - `lib/devserver/manager.ts` — `DevServerState`에 `status`("starting"|"running"|"error")·`port` 필드 추가. `startDevServer()`가 실행 요청 즉시 `status:"starting"`을 기록해 진행 중인 시작을 다른 요청·다른 탭에서도 즉시 확인 가능하게 하고, 실패 시에는 삭제 대신 `status:"error"`(+에러 메시지)로 남겨 Stop을 누르기 전까지 상태가 유지되도록 함. 중복 실행 방지 조건을 `starting`·`running` 모두 포함하도록 확장(기존엔 `running`만 체크). `watchPort()`(신규) — dev 서버 stdout을 최대 30초 동안 관찰해 `Local: http://localhost:3000` 류의 로그에서 포트를 정규식으로 추출, 감지 즉시 리스너 해제. `getDevServerStatus()` 응답에 `status`·`port`·(에러 시) `error` 추가(기존 `running`·`pid` 필드는 유지되어 하위 호환)
  - `lib/devserver/client.ts` — `DevServerStatusResponse`에 `status`(`DevServerRunStatus`)·`port`·`error` 필드 추가
  - `components/developer/DevServerManagerCard.tsx` — Status 배지를 4색(Starting=주황, Running=초록, Stopped=회색, Error=빨강)으로 표시. Start/Restart 성공 후 최대 30초 동안 2초 간격으로 상태를 재조회해 포트가 감지되는 즉시 화면에 반영(`pollUntilPortKnownOrSettled`). Error 상태는 페이지 새로고침 후에도 서버가 기억하고 있는 실제 상태이므로 메시지로 함께 노출. 정보 패널을 Status/Port/PID/URL/Branch/Git 변경 수 6개 항목의 2열 그리드로 재정렬(요청 4번). URL은 Running이고 포트를 알 때만 `http://localhost:{port}` 링크로 표시. Branch·Git 변경 수는 기존에 이미 구현되어 있던 `lib/projects/status.ts`의 `fetchGitStatus()`를 그대로 재사용(신규 Git 로직 없음)
  - Command Engine(`lib/commandEngine/*`)은 이번 회차에서 수정하지 않음 — `executeBackground()`가 이미 반환하던 `process` 핸들에 Dev Server Manager가 직접 stdout 리스너를 붙이는 방식으로 구현해 엔진 자체는 그대로 유지(요청사항 "신규 기능 추가하지 않음" 충족)

### 검증 (Verified)

- `npx tsc --noEmit`, `npm run lint` 통과
- 저장소의 실제 Next.js dev 서버를 임시 기동해 실제 HTTP 요청으로 검증:
  - **포트 감지**: `- Local: http://localhost:4321` 로그를 늦게(500ms 후) 출력하는 스크래치 프로젝트로 Start → 즉시 이어진 Status 조회에서 `port:4321` 정상 감지 확인
  - **4단계 상태**: 초기 `status:"stopped"` → Start 요청이 진행 중인 동안 동시 Status 조회 시 `status:"starting"` 확인 → 완료 후 `status:"running"` → 실패하는 dev 스크립트로 별도 프로젝트를 Start해 `status:"error"`(+에러 메시지)가 Status 재조회에서도 유지됨을 확인 → Stop으로 `status:"stopped"`로 복귀됨을 확인
  - **중복 실행 방지**: 실행 중인 프로젝트에 Start 재요청 → `{"success":false,"error":"이미 실행 중입니다."}` 즉시 반환 확인
  - **화면 렌더링**: `/developer` 페이지 HTML에 Status·Port·PID·URL·Branch·Git 변경 수 6개 라벨 전부 정상 출력 확인
- 테스트에 사용한 프로세스·dev 서버·스크래치 프로젝트는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음), `git status` 결과 의도한 변경 파일만 존재

---

## 2026-07-09 (13)

### 추가 (Added)

- **Development OS — Terminal Engine을 공용 Command Engine으로 확장**: 그동안 Dev Server 전용이던 실행 엔진(`lib/devserver/manager.ts`)을 Development OS의 모든 명령(빌드·테스트·린트, 패키지 설치, Git, 유틸리티)을 실행할 수 있는 공용 엔진(`lib/commandEngine/`)으로 분리·확장. 이번 회차는 엔진만 다루며 UI·API 라우트는 추가하지 않음(사용자 지시)
  - `lib/commandEngine/types.ts`(신규) — `ExecuteOptions`/`ExecuteResult`(1회성 명령, stdout·stderr 분리 수집)·`BackgroundExecuteOptions`/`BackgroundExecuteResult`(dev 서버처럼 종료를 기다리지 않는 장기 실행 명령)·`TerminateResult`·`CommandRecord`/`CommandHistoryStore`(요구사항 5 — 명령 실행 이력 인터페이스) 타입 정의
  - `lib/commandEngine/history.ts`(신규) — `CommandHistoryStore`의 기본 구현 `InMemoryCommandHistoryStore`(최근 200건, 최신순), 모듈 싱글턴 `commandHistoryStore`와 `getCommandHistory()` 노출(스토리지 교체가 필요해지면 인터페이스만 구현하면 되는 구조)
  - `lib/commandEngine/commands.ts`(신규) — 요청된 4개 카테고리(Development: `npm run dev/build/test/lint` · Package: `npm install/update` · Git: `git status/pull/push` · Utility: `code .`/`explorer .`)를 선언적 카탈로그(`COMMAND_CATALOG`)로 정의. "기본 브라우저로 URL 열기"는 인자(URL)가 필요해 카탈로그 대신 `buildOpenUrlCommand(url)`(PowerShell `Start-Process`)로 별도 제공
  - `lib/commandEngine/engine.ts`(신규) — `execute(command, options)`(1회성, 종료까지 대기하며 stdout/stderr 분리 수집 — 요구사항 4), `executeBackground(command, options)`(장기 실행, settleMs 동안 조기 종료가 없으면 성공 판정 후 해당 `ChildProcess` 핸들을 호출자에게 반환해 이후 종료 감지는 호출자가 직접 구독하도록 위임), `terminateProcessTree(pid)`(taskkill 기반, 이미 종료된 PID는 오류로 취급하지 않음 — 기존 Dev Server Manager의 로직을 그대로 이전), `runCatalogCommand(id, cwd)`(카탈로그 항목을 `background` 플래그에 따라 `execute`/`executeBackground`로 자동 분기), `openUrl(url, cwd)`. `lib/terminal/server.ts`의 기존 `buildShellInvocation()`을 그대로 재사용(PowerShell/CMD/Git Bash 실행 인자 구성 중복 없음). 모든 명령 실행은 완료 시 `commandHistoryStore`에 기록되고, 기존 `eventBus`(Logs Manager가 이미 구독 중인 terminal/git 카테고리)에도 동일하게 이벤트를 발행해 재사용
  - `lib/devserver/manager.ts` — 내부 구현을 새 엔진 기반으로 교체(로컬에 있던 `spawn`+수동 settle 로직, `killProcessTree`를 각각 `executeBackground()`/`terminateProcessTree()` 호출로 대체). `startDevServer`/`stopDevServer`/`restartDevServer`/`getDevServerStatus`/`isDevServerRunning`의 시그니처·반환값·동작은 동일하게 유지(요구사항 2·6) — `/api/devserver/*` 4개 라우트와 `DevServerManagerCard.tsx`는 무수정

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint`, `npm run build`(루트 전체, 43개 라우트 정상 생성) 모두 통과
- 실제 HTTP 요청으로 신규 Command Engine 3개 카테고리를 검증(검증 전용 임시 API 라우트를 만들어 실행 후 삭제, 최종 변경분에는 포함되지 않음): **npm run build**(scratch 프로젝트, `execute()` 직접 호출) → `exitCode:0`, stdout에 `"build ok"` 캡처 확인 / **git status**(저장소 루트, 카탈로그 `git:status`) → `exitCode:0`, 실제 `git status` 출력(현재 변경 파일 목록)과 정확히 일치 / **code .**(저장소 루트, 카탈로그 `util:code`) → `exitCode:0`(실제 VS Code 창이 열림)
- 리팩터링에 따른 회귀 여부 확인을 위해 Dev Server Manager의 Status→Start→Status→Restart→Status→Stop→Status를 1회 왕복 실행 — Start(`pid:624`)·Restart(`pid:20552`로 교체)·Stop 전부 이전과 동일하게 정상 동작함을 확인(요구사항 6 충족, 상세 반복 검증은 이전 회차에서 이미 완료되어 반복하지 않음)
- 검증에 사용한 프로세스·dev 서버·스크래치 프로젝트·임시 API 라우트·`.next` 빌드 캐시는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음, `git status` 결과 의도한 변경 파일만 존재)

---

## 2026-07-09 (12)

### 추가 (Added)

- **Development OS — UI Explorer에 화면별 인라인 Preview(미리보기) 추가**: Dev Server Manager를 포함한 화면 전체를 UI Explorer에서 페이지 이동 없이 바로 확인·테스트할 수 있도록 개선(Backend/Terminal Engine 로직은 이번 변경에서 다루지 않음, UI 연결·표시만 다룸)
  - `components/developer/UiMapExplorer.tsx` — 항목별 카드에 "미리보기" 토글 버튼 추가. 열면 카드 하단에 `<iframe src={entry.openUrl}>`가 인라인으로 표시되고("열기" 버튼은 페이지 이동, "미리보기"는 그 자리에서 확인). 항목별로 독립적으로 열고 닫을 수 있도록 `Set<string>` state로 관리
  - `docs/UI_MAP.md` — "Development OS 인덱스"(`/developer`) 행을 "사용 중"으로 갱신하고 Dev Server Manager가 실제 프로세스를 제어함을 반영(이전 회차에 "UI만 구현"으로 적어둔 설명이 이후 Start/Stop/Restart 실구현으로 이미 낡아 있었음)
  - Dev Server Manager 카드 자체(`components/developer/DevServerManagerCard.tsx`, `app/developer/page.tsx`)는 이전 회차에서 이미 요청사항(카드 추가, Status/Port/PID 실시간 표시, Start/Stop/Restart 연결, 마운트 시 자동 조회, 액션 후 자동 갱신, Running/Stopped 배지·필드 규칙, 기존 Card/Badge 재사용)을 모두 충족하고 있어 이번 회차에서는 수정하지 않음

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint` 통과
- 저장소의 실제 Next.js dev 서버를 임시 기동해 `/developer`(카드·Start/Stop/Restart 버튼·Stopped 배지 텍스트 렌더링) `/developer/ui-map`("미리보기" 버튼 렌더링) 페이지가 정상 응답함을 curl로 확인
- Dev Server Manager가 실제로 호출하는 API 경로로 Start → Status → Restart → Status → Stop → Status 1회 왕복 확인: `pid:20340`(Start) → `running:true,pid:20340` → `pid:22444`(Restart) → `running:true,pid:22444` → Stop 성공 → `running:false,pid:null`. Start/Stop/Restart/Status 각 기능의 상세 반복 검증은 이전 회차(2026-07-09 (8)~(11))에서 이미 완료되어 이번 회차에서 반복하지 않음
- 테스트에 사용한 프로세스·dev 서버·스크래치 폴더는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음)

---

## 2026-07-09 (11)

### 추가 (Added)

- **Development OS — Dev Server Manager Restart 기능 실제 구현**: Restart 버튼이 내부적으로 Stop → Start를 순차 실행해 새 PID로 개발 서버를 재시작하도록 구현
  - `lib/devserver/manager.ts` — `restartDevServer(workspacePath)` 추가. `stopDevServer()` 실행 후 성공 시에만 `startDevServer()`로 이어감(Stop 실패 시 기존 프로세스가 살아있을 수 있어 중복 실행을 막기 위해 Start를 시도하지 않고 그대로 실패 반환)
  - `app/api/devserver/restart/route.ts`(신규) — `POST { cwd }` → `restartDevServer()` 위임
  - `lib/devserver/client.ts` — `restartDevServer(cwd)` 클라이언트 함수 추가(응답 형태가 Start와 동일해 `StartDevServerResponse` 재사용)
  - `components/developer/DevServerManagerCard.tsx` — Restart 버튼을 실제 API에 연결, 완료 후 `refreshStatus()`로 Status·PID·Port를 실제 서버 상태 기준으로 즉시 갱신. Start/Stop/Restart 세 액션이 동시에 겹쳐 호출되지 않도록 `isBusy`(세 로딩 상태의 OR)로 버튼을 함께 잠금 처리(더 이상 쓰이지 않는 Mock PID 생성 함수 `generateMockPid` 제거)

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint` 통과
- 저장소의 실제 Next.js dev 서버를 임시 기동 후 실제 HTTP 요청으로 검증: 아무것도 실행 중이지 않을 때 Restart(Stop no-op → Start, PID 956) → Status 일치, 실행 중일 때 Restart(PID 20088로 교체) → Status 일치 → Stop. 이어서 `Start → Restart → Stop`을 3회 반복 실행해 매 회 서로 다른 PID로 정상 재시작되고 Stop 후 `{running:false, pid:null}`로 정확히 돌아옴을 확인. Restart로 교체되기 전의 옛 PID(9252·21536·3096·956)가 `tasklist`에서 실제로 사라졌음을 확인해 이전 프로세스가 고아로 남지 않고 확실히 종료됨을 검증. 테스트에 사용한 프로세스·dev 서버·스크래치 폴더는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음)

---

## 2026-07-09 (10)

### 추가 (Added)

- **Development OS — Dev Server Manager Stop 기능 실제 구현**: Stop 버튼이 Start에서 추적해 둔 PID로 실제 개발 서버 프로세스를 종료하도록 구현
  - `lib/devserver/manager.ts` — `stopDevServer(workspacePath)` 추가. `taskkill /F /T /PID <pid>`로 프로세스 트리 전체를 종료(PowerShell로 감싸 실행한 npm/pnpm/yarn/bun 자식 프로세스까지 함께 종료됨). 실행 중인 프로세스가 없으면(registry에 없음) 즉시 성공으로 처리(안전한 no-op), 이미 종료된 PID(`taskkill` 종료 코드 128)도 오류로 취급하지 않고 성공 처리. 그 외 실패(예: 권한 문제)는 registry에서 제거하지 않고 오류 메시지와 함께 실패 반환
  - `app/api/devserver/stop/route.ts`(신규) — `POST { cwd }` → `stopDevServer()` 위임
  - `lib/devserver/client.ts` — `stopDevServer(cwd)` 클라이언트 함수 추가
  - `components/developer/DevServerManagerCard.tsx` — Stop 버튼을 실제 API에 연결, 종료 후 `refreshStatus()`로 실제 서버 상태를 다시 조회해 Status/PID/Port를 즉시 갱신(성공 시 Stopped·-·- 로 표시됨은 실제 상태 재조회의 결과)

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint` 통과
- 저장소의 실제 Next.js dev 서버를 임시 기동 후 실제 HTTP 요청으로 검증: 실행 중인 프로세스가 없을 때 Stop → 오류 없이 성공, Start(PID 20996) → Status(running:true) → Stop → Status(running:false, pid:null) → Stop 재호출(이미 종료됨, 오류 없이 성공), Start→Stop→Start 반복(2회차 PID 22488도 동일하게 정상 동작). `tasklist`로 종료된 PID가 실제 OS 프로세스 목록에서도 사라졌음을 재확인(단순 registry 제거가 아닌 실제 프로세스 종료임을 확인). 테스트에 사용한 프로세스·dev 서버·스크래치 폴더는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음)

---

## 2026-07-09 (9)

### 추가 (Added)

- **Development OS — Dev Server Manager Status/PID를 실제 서버 상태 기준으로 표시**: 기존에는 Start 성공 시 응답값으로만 잠깐 Status/PID를 표시하고, 페이지를 새로고침하면 실제로는 프로세스가 계속 실행 중이어도 클라이언트 state가 초기화되어 항상 "Stopped/-"로 되돌아가던 문제를 수정. `lib/devserver/manager.ts`의 실행 중 프로세스 registry(Map)를 서버 측 단일 진실 공급원으로 삼아 조회하도록 변경
  - `lib/devserver/manager.ts` — `getDevServerStatus(workspacePath)` 추가(registry에 있으면 `{running:true, pid}`, 없으면 `{running:false, pid:null}`)
  - `app/api/devserver/status/route.ts`(신규) — `GET ?cwd=`으로 위 함수를 노출
  - `lib/devserver/client.ts` — `fetchDevServerStatus(cwd)` 추가
  - `components/developer/DevServerManagerCard.tsx` — `cwd`가 정해지면(마운트·Workspace 전환 시) 실제 상태를 조회해 Status/PID/Port에 반영, Start 성공 직후에도 재조회해 항상 서버의 실제 상태와 일치하도록 수정

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint` 통과
- 저장소의 실제 Next.js dev 서버를 임시 기동 후, 정상 `dev` 스크립트가 있는 스크래치 프로젝트로 (1) Start 이전 상태 조회 → `{running:false, pid:null}`, (2) Start 실행 → `{success:true, pid:19000}`, (3) Start 이후 상태 재조회 → `{running:true, pid:19000}`(Start 응답의 PID와 정확히 일치)까지 실제 HTTP 요청으로 확인. 테스트에 사용한 프로세스·dev 서버·스크래치 폴더는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음)

---

## 2026-07-09 (8)

### 추가 (Added)

- **Development OS — Dev Server Manager Start 버튼 실제 구현**: `/developer` 카드의 Start 버튼이 실제로 현재 프로젝트 경로에서 dev 서버를 실행하도록 구현(성공/실패 여부만 표시, 사용자 지시 범위)
  - `lib/terminal/server.ts` — 기존 `buildShellInvocation()`(PowerShell/CMD/Git Bash 별 실행 인자 구성)을 export해 Dev Server Manager에서 재사용
  - `lib/devserver/manager.ts`(신규) — `startDevServer(workspacePath)`. `lib/projects/detect.ts`의 `detectProjectFiles()`로 packageManager를 재사용 감지해 `npm run dev`/`pnpm dev`/`yarn dev`/`bun run dev` 중 실행. `package.json` 부재·`dev` 스크립트 부재·이미 실행 중인 경우를 사전에 걸러 즉시 실패 반환. 프로세스는 일반 `executeShellCommand()`처럼 종료를 기다리지 않고(dev 서버는 종료되지 않는 프로세스이므로) 2초 동안 조기 종료(`exit`)·실행 오류(`error`)가 없으면 "성공"으로 판정, 경로별로 실행 중인 프로세스를 모듈 싱글턴 Map에 기록(중복 실행 방지)
  - `app/api/devserver/start/route.ts`(신규) — `POST { cwd }` → `startDevServer()` 위임
  - `lib/devserver/client.ts`(신규) — 위 API를 호출하는 클라이언트 함수
  - `components/developer/DevServerManagerCard.tsx` — Start 클릭 시 `useResolvedCwd()`(Terminal/GitHub Manager와 동일하게 현재 Workspace 기준 경로 재사용)로 얻은 cwd로 실제 API를 호출, 성공/실패 여부만 `StatusMessage`(초록/빨강)로 표시. 성공 시 Status/PID는 실제 응답값(spawn된 프로세스의 실제 PID)으로 갱신. Stop/Restart 버튼은 이번 범위에 포함되지 않아 기존 Mock 동작 그대로 유지(주의: 실제로 spawn된 프로세스를 Stop이 아직 종료시키지 못함 — 아래 다음 추천 작업 참고)

### 검증 (Verified)

- `npx tsc --noEmit`(루트), `npm run lint` 통과
- 격리된 스크래치 프로젝트 2종(정상 `dev` 스크립트가 있는 프로젝트, `dev` 스크립트가 없는 프로젝트)을 만들고, 저장소의 실제 Next.js dev 서버를 임시로 기동해 `/api/devserver/start`에 실제 HTTP 요청으로 검증: (1) 정상 프로젝트 → `{success:true, pid:<실제 PID>}` 확인, 실제 프로세스가 살아있음을 `tasklist`로 확인, (2) `dev` 스크립트 없는 프로젝트 → `{success:false, error:"package.json에 dev 스크립트가 없습니다."}` 확인, (3) 이미 실행 중인 경로에 재요청 → `{success:false, error:"이미 실행 중입니다."}` 확인(중복 실행 방지 정상 동작). 검증에 사용한 프로세스·테스트용 dev 서버·스크래치 폴더는 모두 종료·삭제 완료(포트 3000 재확인 결과 LISTENING 없음)

### 다음 추천 작업

- Stop/Restart를 실제로 연결하지 않으면, Start로 spawn된 프로세스가 UI에서 Stop을 눌러도 종료되지 않고 백그라운드에 남습니다(현재는 서버 재시작 전까지 `lib/devserver/manager.ts`의 Map으로만 추적됨). Stop 구현 시 이 Map에서 프로세스를 찾아 종료하는 방식으로 이어서 구현 가능

---

## 2026-07-09 (6)

### 수정 (Fixed)

- **AI Business OS CLI — 프로젝트 재등록 시 경로가 이름 기준으로 갱신되도록 수정**: 실제 새 컴퓨터 재현·값 단위 추적으로 확인된 원인 — `upsertProject()`(`packages/cli/src/lib/projects.js`)가 프로젝트 동일성을 **경로 문자열**로만 판단해, `D:\AI-Web-Master`에서 `C:\Users\cnbiz\AI-Web-Master`로 재등록해도 기존 항목을 덮어쓰지 못하고 별개 항목으로 추가되어 옛 경로가 레지스트리에 계속 남아있었음
  - `isSameProject(a, b)`(신규, 이름 기준 비교)를 분리해 "동일 프로젝트"의 기준을 명시적인 함수로 만들고, `upsertProject()`가 경로가 아닌 이 기준으로 기존 항목을 찾아 **workspacePath만 덮어쓰도록** 수정(새 항목 추가 안 함 → 중복 없음, 옛 경로 값은 대입으로 자연히 사라짐)
  - 더 이상 쓰이지 않게 된 `updateProjectPath()`(이전 시도에서 추가했던 경로-한정 갱신 함수)는 제거

### 추가 (Added)

- **AI Business OS CLI — `ai` 실행 시 PowerShell 세션 자체가 프로젝트 폴더로 이동(Set-Location)**: 기존에는 `ai`가 일반 실행 파일(`ai.cmd`/`ai.ps1`)이라, 내부에서 아무리 `process.chdir()`을 해도 그 효과가 자식 프로세스 자신에게만 미치고 사용자가 실제로 타이핑하는 부모 PowerShell 세션은 전혀 이동하지 않았음(자식 프로세스가 부모 셸의 cwd를 바꿀 수 없다는 OS 프로세스 모델의 근본적 제약 — 버그가 아니라 구조적 한계로 확인). `nvm`/`pyenv`/`conda activate`처럼 **PowerShell 함수**로 `ai`를 다시 감싸는 방식으로 해결
  - `packages/cli/shell/ai-function.ps1`(신규) — `$PROFILE`에 등록되는 `ai` 함수. 실제 CLI(`ai.cmd`, 확장자 명시로 자기 자신을 다시 호출하는 재귀 방지)를 실행한 뒤, CLI가 남긴 최종 작업 경로를 임시 파일에서 읽어 `Set-Location`으로 **이 PowerShell 세션 자신**을 이동시킴
  - `packages/cli/bin/ai.js` — `AI_PWSH_CWD_FILE` 환경변수(PowerShell 함수가 실행 직전에 지정)가 있으면, 프로세스가 어떻게 종료되든(`process.on("exit")`, `menu()`의 명시적 `process.exit(0)` 포함) 그 순간의 `process.cwd()`(이미 `pickProject()`가 chdir해 둔 값)를 그 파일에 기록. 환경변수가 없으면(함수 없이 `ai.cmd` 직접 실행 등) 아무 동작도 하지 않아 기존 사용 방식과 100% 호환
  - `packages/cli/package.json` — `files`에 `shell` 추가(npm 패키징에 포함되도록)
  - `packages/cli/install.ps1` — 새 단계(6-0) 추가: 설치된 패키지 안의 `shell/ai-function.ps1` 경로를 계산해 `$PROFILE`에 dot-source 줄을 추가(기존 `scripts/setup.ps1`의 프로필 등록 패턴과 동일, 중복 삽입 방지). `$PROFILE`은 PowerShell 시작 시에만 읽히므로 설치 완료 안내에 "새 PowerShell 창을 열어야 적용됨" 안내 추가

### 검증 (Verified)

- **재등록 이름 매칭 수정**: 격리 환경에서 `old-D`(경로 A, 이름 `ai-web-master`) 등록 → `old-D` 폴더를 삭제하지 않은 채로 `new-C`(경로 B, 같은 이름)로 재등록 → `projects.json`에 **항목이 여전히 1개**로 유지되고 `workspacePath`만 B로 갱신됨을 확인. `ai register` 없이 그냥 `third-E` 폴더에서 `ai` 실행(자동 감지)만으로도 동일하게 3번째 경로로 갱신됨을 확인(연속 이동 정상 수렴). 이름이 다른 프로젝트는 별도 항목으로 정상 유지됨(회귀 없음)
- **PowerShell cd 기능**: 실제 `npm install -g <경로> --force`로 격리된 npm prefix에 설치(`shell/ai-function.ps1` 포함 확인) → 새 PowerShell 프로세스에서 해당 함수를 dot-source(실제 설치 시 `$PROFILE`에 등록되는 것과 동일한 파일) → 프로젝트를 1개만 등록 → **무관한 폴더**(`...\Users-cnbiz`)로 이동 후 `ai` 실행(표준입력으로 메뉴 종료 "0" 전달) → 실행 완료 후 **`$PWD.Path`가 실제로 `...\AI-Web-Master`로 바뀌어 있음을 확인**(요청하신 "PS C:\Users\...> → ai → PS C:\...\AI-Web-Master>" 시나리오와 정확히 일치)
- **회귀 확인**: `AI_PWSH_CWD_FILE` 환경변수 없이 `ai.cmd`를 직접 실행(함수 없는 환경, 예: cmd.exe)해도 `--version`/`--help` 정상 동작함을 확인 — 기존 사용 방식에 영향 없음
- `install.ps1`·`shell/ai-function.ps1` PowerShell 구문 검사(`Parser::ParseFile`) 통과, `bin/ai.js` `node --check` 통과, `npm pack --dry-run`으로 `shell/ai-function.ps1`이 패키징 대상에 포함됨을 확인

---

## 2026-07-09 (5)

### 조사 (Investigated) — 사용자의 후속 재현: PATH는 정상인데 설치된 CLI가 구버전

- 사용자가 새 컴퓨터에서 `Get-Command ai` 결과(`...\npm\ai.ps1`, 단일 경로)를 확인해 PATH 자체는 정상임을 직접 확인했고, 그럼에도 `ai --version`(당시엔 미지원)·`project`/`register`가 없다고 재보고. "PATH가 아니라 CLI 엔트리포인트·빌드 과정을 봐달라"는 요청에 따라 재조사
  - `packages/cli/package.json`에 build/dist 단계가 없음을 재확인(스크립트 없음, TypeScript 컴파일·번들링 없음) — `bin/ai.js`가 `src/*.js`를 CommonJS로 직접 `require()`하는 순수 소스 배포 구조라 "dist가 최신인지"는 애초에 해당 사항이 없음
  - `.npmignore`(루트·`packages/cli` 모두 없음), 루트 `.gitignore`에도 `packages/` 관련 제외 규칙이 없어 `files` 필드 기반 패키징을 방해할 요소가 없음을 재확인
  - npm이 실제로 생성하는 `ai.ps1` 셸(전역 표준 템플릿)을 직접 열어 확인 — `$basedir/node_modules/@cnbiz/ai-business-os-cli/bin/ai.js`라는 **고정 경로**를 실행할 뿐, 별도 캐시·버전 판단 로직이 전혀 없음(즉 설치된 패키지 폴더의 실제 파일 내용이 오래됐다면 그것은 100% "그 경로에 실제로 설치된 내용 자체가 오래된 것"이며, 셸 자체의 문제일 수 없음)
  - 결론: 소스에 build 단계가 없고 셸도 고정 경로 위임만 하므로, 남은 유일한 설명은 "그 컴퓨터에 실제로 설치된 패키지 파일 자체가 오래된 소스로부터 만들어졌다"는 것 — 가장 유력한 경로는 여전히 오래된 클론에서 `setup.ps1`을 실행한 경우

### 추가 (Added)

- **AI Business OS CLI — 설치된 패키지에 실제 커밋 해시를 새겨넣어 "설치된 코드가 어느 커밋인지" 원격 확인 없이 즉시 대조 가능하게 함**: 단순 semver 버전(`0.2.0`)만으로는 다음 기능 추가 전까지 신구 구분이 안 되는 근본적 한계가 있어, 설치 시점마다 바뀌는 정보(커밋 해시)를 설치된 패키지 안에 직접 남기도록 개선
  - `packages/cli/src/buildInfo.js`(신규) — `module.exports = { commit: null }`. 소스에서 직접 실행할 때(설치 없이 `node bin/ai.js`)의 기본값
  - `packages/cli/bin/ai.js` — `CLI_VERSION`에 `buildInfo.commit`이 있으면 `v0.2.0+<커밋 7자리>` 형태로 이어붙여 `ai --version`/`ai --help` 양쪽에 표시
  - `packages/cli/install.ps1` — `npm install -g` 직전에 `src/buildInfo.js`를 현재 `git rev-parse --short HEAD` 값으로 잠깐 덮어써 패키징하고, 설치 성공/실패와 무관하게 `finally`에서 반드시 원래 내용으로 복원(소스 트리 git 상태를 깨끗하게 유지). 세 곳(기본 설치·사용자 prefix 재시도·shim 누락 시 자동 복구 재설치)에서 모두 이 커밋 해시가 적용되도록 `try/finally`로 install 구간 전체를 감쌈

### 수정 (Fixed)

- **위 기능을 실제로 검증하는 과정에서 직접 재현·발견한 버그**: `install.ps1`이 `src/buildInfo.js` 원본을 `Get-Content -Raw`로 읽었는데, Windows PowerShell 5.1의 `Get-Content` 기본 인코딩이 BOM 없는 UTF-8 파일의 한글을 시스템 코드페이지로 잘못 해석해, 복원 시 파일의 한글 주석이 깨진 상태로 저장되는 사고가 실제로 발생함(저장소의 실제 파일이 한 차례 깨졌다가 즉시 원본으로 복구·재검증됨 — 커밋에는 깨진 상태가 포함되지 않음). `[System.IO.File]::ReadAllText(path, UTF8Encoding($false))`로 읽기를 명시적 UTF-8로 교체해 근본 수정

### 검증 (Verified)

- 실제 저장소의 `packages/cli/src/buildInfo.js`를 대상으로, `install.ps1`이 하는 것과 동일한 "커밋 해시 삽입 → 격리된 npm prefix에 설치 → 원본 복원" 시퀀스를 그대로 실행(전역 npm/PATH는 건드리지 않도록 `--prefix`만 스크래치 경로로 격리, 소스 파일 자체는 실제 경로 사용)
  - 삽입된 커밋 해시로 설치된 CLI의 `ai --version` → `0.2.0+eac5396`(당시 HEAD) 정확히 표시됨을 확인
  - **인코딩 버그를 이 과정에서 실제로 재현**(첫 시도에서 한글 주석이 깨진 채 복원됨을 발견) → 원본을 MD5 해시로 정확히 복구 확인 → 인코딩을 명시적 UTF-8로 수정 → 재실행 시 복원된 파일이 원본과 바이트 단위로 완전히 동일함(`RESTORE_OK`)을 확인
- `install.ps1` 전체 PowerShell 구문 검사(`Parser::ParseFile`) 통과, `bin/ai.js`·`buildInfo.js` `node --check` 통과
- 이 컴퓨터에 이미 있던 실제 전역 설치(저장소로의 `npm link` 방식 Junction)는 이번 변경으로 건드리지 않음(테스트를 격리된 prefix로만 수행) — 사용자의 다음 설치/재설치부터 새 진단 기능이 적용됨

---

## 2026-07-09 (4)

### 검증 (Verified) — 새 컴퓨터에서 `ai --help`에 프로젝트 명령이 안 보인다는 보고 조사

- 사용자가 실제 새 컴퓨터에서 `setup.ps1` 설치 후 `ai --help`에 `ai project`/`ai register`가 표시되지 않는다고 보고. 아래 절차로 원인 조사
  - `npm pack --dry-run`으로 `packages/cli`가 패키징하는 실제 파일 목록을 확인 — `src/commands/project.js`·`src/commands/register.js`·`src/lib/projectPicker.js` 등 신규 파일 전부 포함됨을 확인(패키징 누락 아님)
  - `setup.ps1`/`install.ps1`이 실제로 실행하는 `npm install -g "<packages/cli 경로>" --force` 명령을, 실사용자 npm 전역 환경을 건드리지 않도록 격리된 npm prefix에 그대로 재현해 두 시나리오로 검증: (1) 완전히 새로운 설치 → `ai --help`에 `ai project`/`ai register` 정상 표시, (2) 이 세션 이전 커밋(`73429c7`, project/register 없음)을 먼저 설치한 뒤 최신 코드로 재설치(업그레이드 시나리오, `git archive`로 구버전 소스 추출해 재현) → 정확히 최신 코드로 갱신되어 두 명령이 나타남을 확인
  - 이 컴퓨터에 이미 설치되어 있던 실제 전역 `ai`(`%APPDATA%\npm`)도 재확인 — `npm link` 방식(저장소로의 디렉터리 Junction)이라 항상 최신 소스를 그대로 반영하고 있었고, 실제로 `ai --help`에도 정상 표시됨을 확인
  - **결론**: 코드 연결·패키징·`npm install -g --force`를 통한 설치/업그레이드 메커니즘 자체는 정상 동작함을 재현 검증으로 확인. 새 컴퓨터에서 재현된 문제의 가장 유력한 원인은 그 컴퓨터의 저장소 클론이 최신 커밋 이전 상태에서 `setup.ps1`을 실행했을 가능성(설치 스크립트는 항상 로컬 클론에 있는 코드 그대로를 패키징하므로, 클론이 오래되면 오래된 코드가 설치되는 것은 설계상 당연한 동작) — 사용자가 즉시 스스로 판별할 수 있도록 아래 진단 기능을 추가

### 추가 (Added)

- **AI Business OS CLI — 설치된 버전 확인 명령 및 중복 설치 감지**: "설치는 됐는데 새 기능이 안 보인다"는 상황을 사용자가 직접, 즉시 진단할 수 있도록 개선
  - `packages/cli/package.json` — 버전 `0.1.0` → `0.2.0`(프로젝트 런처·자동 등록 등 이번 기능 묶음 반영, 이후 버전 비교의 기준점)
  - `packages/cli/bin/ai.js` — `ai --version`/`ai -v`(신규) 추가: 설치된 CLI의 실제 버전만 출력. `ai --help` 첫 줄에도 버전(`AI Business OS CLI  v0.2.0`) 표시 — 새 컴퓨터에서 이 값이 예상보다 낮으면 재클론/재설치가 필요하다는 신호로 바로 알 수 있음
  - `packages/cli/install.ps1` — ① 최종 점검에 `ai --version` 실행 추가(설치 로그에 버전이 항상 남음). ② **중복 설치 감지**: `Get-Command ai -All`로 PATH상에 `ai` 명령이 여러 곳에 있는지 확인해, 방금 설치/갱신한 위치가 PATH 우선순위상 맨 앞이 아니면("오래된 설치가 대신 실행될 수 있음") 발견된 모든 경로와 함께 명시적으로 경고

### 검증 (Verified)

- 격리된 npm prefix에 재설치 후 `ai --version` 실행 → `0.2.0` 정상 출력, `ai -h`의 첫 줄에도 `v0.2.0` 반영 확인
- 중복 설치 감지 로직을 별도 스크립트로 추출해 검증: PATH 앞쪽에 구버전 위치, 뒤쪽에 신버전 위치를 두고 `Get-Command ai -All` 기반 로직 실행 → "PATH에서 ai 명령이 N곳에서 발견", 우선순위 1번 표시(`→`), "방금 설치/갱신한 위치가 최우선이 아님" 경고까지 의도대로 정확히 동작함을 확인
- `install.ps1` 전체 PowerShell 구문 검사(`Parser::ParseFile`) 통과, `bin/ai.js` `node --check` 통과

---

## 2026-07-09 (3)

### 수정 (Fixed)

- **AI Business OS CLI — 새 컴퓨터 첫 실행(First Run) 시 `ai`가 프로젝트를 찾지 못하던 문제 수정**: 사용자가 새 컴퓨터에서 `setup.ps1` 설치 후 `ai`를 실행했을 때, 그동안 `setup.ps1`이 전역 `ai` 명령만 설치하고 프로젝트 레지스트리(`~/.ai-business-os/projects.json`)에는 아무것도 등록하지 않아 "최근 프로젝트" 목록이 항상 비어있던 것을 실제 재현 보고를 통해 확인. 아래 두 가지로 해결
  - `packages/cli/src/commands/register.js`(신규) — `ai register --path <경로>`. 프롬프트 없이 지정된 경로를 프로젝트 레지스트리에 즉시 등록/갱신하는 비대화형 명령(설치 스크립트에서 안전하게 호출하기 위함). `packages/cli/bin/ai.js`에 라우팅 및 `--help` 안내 추가
  - `scripts/setup.ps1` — 9번째 단계 "Project Registration" 추가. 8번(AI CLI 설치) 단계에서 확인된 `ai.cmd`의 실제 파일 경로를 직접 호출해 `ai register --path <이 저장소 루트>`를 실행, 이 저장소(ai-web-master) 자신을 자동 등록한다(PATH가 아직 이 세션에 반영되지 않았어도 항상 동작). 설치 완료 안내(Next Step)에도 `ai` 실행 시 이 프로젝트가 자동으로 열린다는 안내를 추가

### 추가 (Added)

- **AI Business OS CLI — 등록된 프로젝트가 1개뿐이면 선택 없이 자동으로 열기**: 기존에는 프로젝트가 1개만 등록되어 있어도 매번 "번호를 선택하세요(Enter=현재 폴더)"를 물었음 — 새 컴퓨터에서 프로젝트가 정확히 1개(방금 설치한 이 저장소)뿐인 가장 흔한 첫 실행 상황에서도 매번 Enter를 눌러야 했던 불필요한 단계였음
  - `packages/cli/src/lib/projectPicker.js`(`pickProject()`) — 최근 프로젝트가 정확히 1개면 목록 표시·프롬프트 없이 곧바로 그 프로젝트로 `process.chdir()`(필요한 경우)하고 반환. 2개 이상일 때는 기존과 동일하게 번호 선택 목록을 표시(회귀 없음)

### 검증 (Verified)

- 실사용자 레지스트리(`~/.ai-business-os/projects.json`, 이 컴퓨터에는 아직 파일 자체가 없음을 사전 확인)를 건드리지 않도록 `USERPROFILE`을 스크래치 홈으로 오버라이드한 격리 환경에서 실제 `node bin/ai.js` 실행으로 검증(종료 후 스크래치 폴더 전부 삭제)
- **`ai register` 등록·멱등성**: 프로젝트가 전혀 등록되지 않은 상태에서 관계없는 폴더(cwd)로부터 `ai register --path <projA>` 실행 → 프롬프트 없이 즉시 등록되고 `projects.json`에 반영됨을 확인. 동일 경로로 재실행해도 중복 항목 없이 `lastOpenedAt`만 갱신됨을 확인(setup.ps1을 여러 번 실행해도 안전)
- **1개 프로젝트 자동 열기(cd 불필요)**: 등록된 프로젝트가 1개(projA)뿐인 상태에서, 그와 무관한 폴더에서 `ai project` 및 `ai menu`(= 맨 `ai`) 각각 실행 → "최근 프로젝트" 목록·선택 프롬프트가 전혀 나타나지 않고 "프로젝트 자동 열기" 로그와 함께 즉시 projA로 전환됨을 확인. `ai project`에서는 이어서 Repo(Git 브랜치·변경 건수)가 projA 기준으로 정확히 표시됨을 확인, `ai menu`에서는 메인 메뉴 배너가 즉시 projA로 표시됨을 확인
- **2개 이상이면 선택 메뉴 유지(회귀 확인)**: 두 번째 프로젝트(projB)를 추가 등록한 뒤 다시 무관한 폴더에서 `ai project` 실행 → 이번엔 기존과 동일하게 번호 선택 목록(1·2번)이 정상적으로 다시 표시됨을 확인
- `setup.ps1` 전체 PowerShell 구문 검사(`[System.Management.Automation.Language.Parser]::ParseFile`) 통과. 신규/수정 JS 파일(`bin/ai.js`, `commands/register.js`, `lib/projectPicker.js`) `node --check` 구문 검증 통과
- **미실행 항목**: `setup.ps1` 9번 단계 자체(PowerShell에서 실제 `& $aiCmdPath register ...` 호출)는 8번 단계(AI CLI 설치)와 동일한 방식으로 실제 `ai register` 명령을 격리 환경에서 검증했으므로 전체 `setup.ps1`을 처음부터 재실행하는 통합 테스트는 반복하지 않음(Testing Policy: 통합 테스트 1회 원칙, 8번 단계 자체는 이전 세션에서 이미 전 구간 실행 검증됨)

---

## 2026-07-09 (2)

### 추가 (Added)

- **AI Business OS CLI — `ai project` 프로젝트 런처 신규 추가**: 이전 작업(2026-07-09)에서 대화형 메뉴 진입 시에만 동작하던 프로젝트 선택을, `cd` 없이 곧바로 "선택 → 이동 → VS Code/dev 서버 실행"까지 이어지는 독립 명령 `ai project`로 확장. `ai --help`에도 표시됨
  - `packages/cli/src/lib/projectPicker.js`(신규) — 기존 `menu/projectSelect.js`에 있던 "현재 폴더 자동 인식·등록 → 최근 프로젝트 목록 표시 → 번호 선택 → `process.chdir()`" 핵심 로직을 `pickProject()`로 추출(중복 제거). `ai project`와 `ai`/`ai menu` 양쪽이 이 함수를 공유
  - `packages/cli/src/commands/menu/projectSelect.js` — `pickProject()`를 호출하는 얇은 래퍼로 축소(동작 변경 없음)
  - `packages/cli/src/commands/project.js`(신규) — `ai project` 명령. `pickProject()`로 선택받은 뒤 프로젝트명·경로·**Repo(Git 브랜치·변경 건수)**를 곧바로 화면에 표시(선택한 프로젝트로 전환됐음을 명확히 보여줌), "VS Code와 dev 서버를 실행할까요? (Y/n)"를 물어 Y(기본값)면 기존 `devmode()`를 그대로 재사용해 VS Code·`npm run dev`·실시간 미리보기·Visual Editor까지 이어서 실행
  - `packages/cli/bin/ai.js` — `project` 명령 라우팅 추가, `--help` 출력에 `ai project` 안내 추가
  - 레지스트리는 기존과 동일하게 사용자 홈 기준 전역 설정(`~/.ai-business-os/projects.json`)이라 별도 설정 없이 새 컴퓨터에서도 동일하게 동작함

### 검증 (Verified)

- 실사용자 레지스트리를 건드리지 않도록 `USERPROFILE`을 스크래치 홈으로 오버라이드한 격리 환경에서 실제 `node bin/ai.js` 실행으로 검증(종료 후 스크래치 폴더 전부 삭제)
- `ai --help` 출력에 `ai project` 안내 문구가 정상 표시됨을 확인
- `pickProject()` 추출(리팩터링) 이후 기존 `ai menu` 흐름(프로젝트 자동 인식·목록 표시·선택·메인 메뉴 진입·종료)이 회귀 없이 그대로 동작함을 재확인
- `ai project`를 projB(현재 폴더)에서 실행 → 최근 목록에 B(현재 폴더)·A 표시 → "2"(A) 선택 → 화면에 "프로젝트: scratch-project-a", "경로: ...projA", **"Repo: master (clean)"**가 즉시 표시됨을 확인(시작 폴더는 B였음에도 A의 실제 Git 상태가 정확히 조회됨 — `chdir`가 정상 적용되었음을 재확인). "VS Code와 dev 서버를 실행할까요?" 프롬프트에서 "n" 입력 시 정상적으로 건너뛰고 종료됨을 확인
- VS Code·새 터미널 창을 실제로 여는 "Y" 경로는, 동일한 `devmode({ path })` 호출을 이전 작업(`devStart()`)에서 이미 검증했고 파라미터 전달 방식이 동일하므로 사용자 화면에 실제 창을 띄우는 재검증은 생략(자동 테스트 정책상 반복 검증 지양)
- 수정/신규 파일(`bin/ai.js`, `lib/projectPicker.js`, `commands/project.js`, `commands/menu/projectSelect.js`) 전체 `node --check` 구문 검증 통과

---

## 2026-07-09

### 추가 (Added)

- **AI Business OS CLI — 프로젝트 자동 인식·최근 프로젝트 선택**: `ai` 실행 시 매번 프로젝트를 수동으로 `cd`해서 찾아다니던 것을, 현재 폴더를 자동 인식하고 최근 프로젝트 목록에서 번호로 골라 바로 그 프로젝트에서 실행할 수 있도록 개선
  - `packages/cli/src/lib/projects.js` — `upsertProject()`(경로 기준으로 이미 등록된 프로젝트면 최근 사용 시각만 갱신, 없으면 신규 등록 — 중복 등록 방지), `getRecentProjects()`(최근 사용순 정렬), `normalizePath()`(Windows 경로 대소문자·구분자 차이를 흡수하는 비교용 정규화) 추가
  - `packages/cli/src/lib/currentProject.js`(신규) — 현재 폴더가 "프로젝트"인지(package.json 존재 또는 Git 저장소) 판별하는 `detectCurrentProject()`. 프로젝트가 아닌 임의의 폴더(예: 바탕화면)는 레지스트리에 등록하지 않음
  - `packages/cli/src/commands/menu/projectSelect.js`(신규) — `ai` 실행 시 1회 호출되는 `selectSessionProject()`. 현재 폴더 자동 인식·등록 → 최근 프로젝트 최대 8개를 번호와 함께 표시(현재 폴더는 "← 현재 폴더" 표시) → 번호 선택 시 해당 프로젝트 경로로 `process.chdir()` → 최근 사용 시각 갱신. 선택할 프로젝트가 전혀 없으면(레지스트리 비어있고 현재 폴더도 프로젝트가 아님) 프롬프트 없이 바로 진행
  - `packages/cli/src/commands/menu/index.js` — `menu()` 시작 시(메인 메뉴 루프 진입 전) `selectSessionProject()` 호출. 이후 메뉴 상단 배너("프로젝트"·"경로")는 매 루프마다 `process.cwd()`를 다시 읽으므로 선택된 프로젝트가 자동으로 반영됨(Repo 표시 자동 변경). Git 상태·개발 시작 등 나머지 모든 메뉴 기능도 `process.cwd()`를 그대로 사용하므로 별도 수정 없이 선택된 프로젝트를 대상으로 자동 실행됨
  - `packages/cli/src/commands/menu/actions.js` — `devStart()`가 이미 선택된 프로젝트 경로(`process.cwd()`)를 `devmode({ path })`로 명시 전달해, 기존에 `devmode`가 자체적으로 다시 묻던 프로젝트 선택 프롬프트가 메뉴 흐름에서 중복 표시되지 않도록 수정
  - `ai new`·`ai devmode`·`ai deploy`·`ai doctor`(단독 실행)의 기존 동작은 변경하지 않음 — 프로젝트 선택 단계는 `ai`/`ai menu`(대화형 메뉴 진입) 시점에만 적용됨

### 검증 (Verified)

- 실제 사용자 레지스트리(`~/.ai-business-os/projects.json`)를 건드리지 않도록 `USERPROFILE` 환경변수를 스크래치 홈 디렉터리로 오버라이드한 격리 환경에서 실제 `node bin/ai.js menu`를 실행해 검증(스크래치 프로젝트 폴더 2개 생성 후 종료 시 전부 삭제)
- **자동 인식·등록**: 등록된 프로젝트가 하나도 없는 상태에서 package.json이 있는 폴더(projA)에서 최초 실행 → 프로젝트 선택 화면에 자동으로 1개 항목("← 현재 폴더" 표시)이 나타나고, `projects.json`에 새 항목이 실제로 생성됨을 확인
- **최근 프로젝트 선택 + 자동 실행 + Repo 표시 변경**: 다른 프로젝트 폴더(projB)에서 실행 → 최근 목록에 B(현재 폴더, 1번)·A(2번) 둘 다 표시됨을 확인. 번호 "2"(A) 선택 → 메뉴 상단 배너가 즉시 "프로젝트: scratch-project-a", "경로: ...projA"로 바뀜을 확인(실행 시작 폴더는 B였음에도 A로 전환) — `process.chdir()`가 실제로 적용되어 이후 모든 메뉴 기능이 A를 대상으로 동작함을 확인
- **최근 사용 시각 갱신**: 위 선택 이후 `projects.json`에서 A의 `lastOpenedAt`이 B보다 최신으로 갱신됨을 확인(다음 실행 시 A가 목록 최상단에 오름)
- **중복 등록 방지**: 동일 경로(A·B)에서 총 3회 실행했음에도 `projects.json`에 경로당 정확히 1개 항목만 유지됨을 확인(경로 기준 upsert 정상 동작)
- **프로젝트가 아닌 폴더 처리**: package.json도 Git 저장소도 아닌 폴더에서 실행 → 레지스트리에 등록되지 않고(항목 수 2건 유지), 최근 목록(A·B)은 정상 표시되며 Enter 시 현재 폴더로 정상 진행됨을 확인
- 수정한 5개 파일 전체 `node --check` 구문 검증 통과

---

## 2026-07-08 (10)

### 추가 (Added)

- **AI Business OS CLI — 메뉴 런처에 "설치 / 업데이트" 최상위 항목 복원**: V5에서 "설정" 하위로 재배치됐던 `🛠 설치 / 업데이트`를 다시 최상위 1번으로 복원(새 컴퓨터에서도 메뉴만으로 설치를 진행할 수 있어야 한다는 목적에 맞춤). 나머지 항목은 한 칸씩 밀려 최종 순서는 1.설치/업데이트 2.개발 시작 3.프로젝트 관리 4.환경 점검 5.UI Explorer 6.Claude Code 7.ChatGPT 8.Git 관리 9.설정(도움말은 기존과 동일하게 `H` 단축키로 접근). "설정" 하위에 중복으로 있던 "설치 / 업데이트 실행" 옵션은 최상위와 중복되므로 제거
  - `packages/cli/src/commands/menu/actions.js` — `install()`이 `spawnSync`의 결과(종료 코드)를 직접 확인하도록 개선. 기존에는 `scripts/setup.ps1`을 실행만 하고 결과를 확인하지 않았으나, 이제 종료 코드 0이면 "완료되었습니다.", 0이 아니면 "설치가 완료되지 않았습니다 (종료 코드: N)"을 명확히 출력. `install`을 다시 `module.exports`에 등록(menu.json이 최상위 action으로 참조)
  - `packages/cli/src/config/menu.json` — 위 순서로 전면 재배열

### 수정 (Fixed)

- **실제로 재현된 버그: cwd가 npm workspaces 멤버 폴더 안일 때 `설치 / 업데이트`가 항상 실패하던 문제**: 메뉴의 "설치 / 업데이트"를 실제로 실행해 검증하던 중 발견. `scripts/setup.ps1`이 호출하는 `packages/cli/install.ps1`의 `npm config get prefix`가, 이 명령을 실행하는 프로세스의 현재 작업 폴더(cwd)가 npm workspaces 멤버 폴더(예: 이 저장소의 `packages/cli` 자체) 안에 있으면 `ENOWORKSPACES` 오류로 실패하고, 그 결과로 `$npmPrefix`가 `$null`이 되어 이후 모든 단계가 연쇄적으로 깨짐(`ai.cmd` 생성 확인 실패 → 설치 항목 전체 실패). `cwd`가 저장소 루트일 때는 재현되지 않고, 워크스페이스 "멤버" 폴더 안일 때만 재현됨을 직접 검증으로 확인 — 개발자가 `packages/cli`에서 작업하다 `ai`를 실행하는 실제 시나리오에서 발생할 수 있는 문제였음
  - `packages/cli/install.ps1`·`scripts/setup.ps1` — 두 곳의 `npm config get prefix` 호출에 `--workspaces=false`를 추가해 cwd와 무관하게 항상 전역 prefix를 올바르게 조회하도록 수정

### 검증 (Verified)

- **버그 재현 및 수정 확인**: `D:\ai-web-master\packages\cli`(워크스페이스 멤버 폴더)를 cwd로 `npm config get prefix`를 직접 실행해 `ENOWORKSPACES` 실패를 재현 → `--workspaces=false` 추가 후 동일 위치에서 정상 값 반환 확인. 이 cwd에서 메뉴의 "설치 / 업데이트"를 실제로 실행해(네이티브 PowerShell 환경에서 직접 확인) 수정 전 실패 → 수정 후 "완료되었습니다." 성공 메시지와 함께 정상 종료(코드 0, 약 8~9초 소요)까지 재확인
- **설치 성공 경로**: 실제 저장소 루트 기준으로도 메뉴를 통해 `scripts/setup.ps1`이 정상 실행되고 진행 상황이 그대로 출력되며 완료 메시지가 표시됨을 확인
- **설치 실패 경로**: 의도적으로 `exit 1`을 반환하는 가짜 `scripts/setup.ps1`을 별도 스크래치 저장소에 만들어 실행 — 스크립트 자체 출력이 그대로 표시되고, `설치가 완료되지 않았습니다 (종료 코드: 1)`로 원인이 명확히 보고된 뒤 메인 메뉴로 복귀함을 확인
- **회귀 테스트**: 스크래치 Git 저장소에서 전체 메뉴(1 설치/업데이트-저장소 없음 안내, 3 프로젝트 관리, 4 환경 점검, 5 UI Explorer, 7 ChatGPT, 8 Git 관리의 상태 확인/저장 및 업로드, 9 설정의 중복 옵션 제거 확인, H/R/잘못된 입력/0 종료)를 자동화 테스트로 재확인. 오류 복원력 테스트(동기 예외·미처리 비동기 거부, 새 번호로 갱신)도 재실행해 정상 동작 확인. `menu.json`에 임시 항목을 추가하는 확장성 테스트도 재확인 후 원복

---

## 2026-07-08 (9)

### 변경 (Changed)

- **AI Business OS CLI — 메뉴 런처(Menu Launcher) V5: 개발자 메인 런처(Home Launcher)로 메뉴 재구성**: 요청된 순서(개발 시작 → 프로젝트 관리 → 환경 점검 → UI Explorer → Claude Code → ChatGPT → Git 관리 → 설정 → 도움말 → 종료)로 `src/config/menu.json`을 전면 재구성. 기존 기능은 전부 남기되, 최상위 메뉴에서 빠진 항목은 아래로 재배치해 "기존 기능을 깨뜨리지 말 것" 원칙을 지킴
  - **신규**: `📁 프로젝트 관리`(action: `projectManage`, 신규) — 등록된 프로젝트 목록 표시, 신규 프로젝트 등록(기존 `ai new`/`newProject()` 그대로 재사용). `💬 ChatGPT`(action: `chatgpt`, 신규) — `https://chat.openai.com/`을 브라우저로 열기
  - **통합**: 기존 최상위 항목이던 `Git 동기화`·`저장 및 업로드`를 `🔄 Git 관리`(action: `gitManage`, 신규) 하나로 통합 — 하위에 `1.상태 확인`(신규 `showGitStatus()`) `2.동기화(pull)` `3.저장 및 업로드(commit+push)` 서브메뉴 제공. 기존 `gitSync()`/`saveUpload()` 함수는 그대로 유지되어 내부적으로 재사용됨(동작 변경 없음)
  - **재배치**: 최상위 메뉴에서 빠진 `🛠 설치 / 업데이트`는 `⚙ 설정` 하위 옵션(`2.설치 / 업데이트 실행`)으로 이동 — 기존 `install()` 함수 그대로 재사용, 실행 결과·안내 메시지 동일
  - **신규 메뉴 타입**: `9.📖 도움말`에 `type: "help"`를 추가해, 번호로 선택해도 `H` 단축키와 완전히 동일한 도움말 화면이 뜨도록 통합(같은 코드 경로 재사용). `menu.json` 검증 로직(`loadMenuConfig`)도 `type: "help"` 항목은 `action`/`command`가 없어도 되도록 반영
  - `menu.json` 기반 구조·"설정 파일만 수정하면 메뉴 추가/삭제 가능" 원칙은 V2~V4와 동일하게 유지(코드 변경 없이 항목 추가/삭제로 검증 완료)

### 검증 (Verified)

- 실제 저장소에서 새 메뉴 순서(1~9, 0)가 요청대로 정확히 표시됨을 확인
- 스크래치 Git 저장소(원격 없음)에서 전체 시나리오 자동화 테스트: 2(프로젝트 관리 진입/복귀), 3(환경 점검, 기존 기능 회귀 확인), 4(UI Explorer), 6(ChatGPT), 7(Git 관리 → 상태 확인/동기화/저장 및 업로드 3개 하위 옵션 모두), 8(설정 → 새로 추가된 "설치/업데이트 실행" 옵션이 저장소 전용 파일 없음을 정상 안내), 9(도움말, 번호 선택)와 `H` 단축키가 동일한 도움말 화면을 띄우는지, `R`(새로고침), 잘못된 입력, `0`(종료)까지 전부 정상 동작 확인. 프로세스 정상 종료 코드 0 확인
- **회귀 테스트**: V3의 오류 복원력 테스트(동기 예외·미처리 비동기 거부 몬키패치, UI Explorer 키 번호를 5→4로 갱신)를 재실행 — V5 구조 변경 후에도 여전히 정상 동작(크래시 없이 메인 메뉴 복귀) 확인
- **확장성 재확인**: `menu.json`에 `type: "shell"` 임시 항목을 코드 변경 없이 추가해 정상 로드됨을 확인한 뒤 원복 — "menu.json만 수정하면 메뉴 추가" 요구사항이 V5 구조에서도 유지됨을 확인

---

## 2026-07-08 (8)

### 추가 (Added)

- **AI Business OS CLI — 메뉴 런처(Menu Launcher) V4: 일반 사용자용 시작 화면·단축키**: `ai` 실행 시 보이는 화면을 "일반 사용자도 쉽게 사용할 수 있는" 형태로 재구성
  - `packages/cli/src/commands/menu/index.js` — 시작 화면에 CLI 자체 버전(`packages/cli/package.json`의 `version`)과 로고(제목) 표시, 현재 프로젝트명(현재 폴더의 `package.json`의 `name`, 없으면 폴더명)과 현재 경로(`process.cwd()`) 표시, 하단에 `H : 도움말 / R : 새로고침 / Q : 종료` 안내 바 추가. 메뉴 항목 번호·단축키에 색상 적용(`packages/cli/src/lib/log.js`에 `boldCyan`/`boldYellow` 색상 추가)
  - **단축키**: `H`(대소문자 무관) — 전체 메뉴·단축키 설명을 보여주는 도움말 화면. `R` — 코드 재시작 없이 `menu.json`을 다시 읽어들여 즉시 반영(메뉴를 설정 파일만 수정해 추가/삭제하는 워크플로와 자연스럽게 연결됨). `Q` — 숫자 종료 키(`menu.json`의 `exitKey`)와 동일하게 즉시 종료
  - 기존 숫자 선택·자동 메인 메뉴 복귀·V3의 오류 복원력(uncaughtException/unhandledRejection 안전망)·종료 시 `process.exit(0)`·`menu.json` 기반 구조는 변경 없이 그대로 유지

### 검증 (Verified)

- 실제 저장소(`D:\ai-web-master`)에서 시작 화면에 배너·버전(`v0.1.0`)·프로젝트명(`ai-web-master`)·경로·하단 도움말 바가 모두 정상 표시됨을 확인
- `H`(도움말 화면 표시), `R`(menu.json 재로드 성공 메시지), 잘못된 입력(`99`) 처리, 기존 기능(`3` 환경 점검) 정상 동작, 소문자 `q`로 종료까지 자동화 테스트로 전체 흐름 확인, 프로세스 정상 종료 코드 0 확인
- **회귀 테스트**: V3에서 작성한 오류 복원력 테스트(동기 예외·미처리 비동기 거부 몬키패치)와 스크래치 Git 저장소 테스트(항목 1·5·6·7·8)를 새 프롬프트 문구(`선택 >`)에 맞게 갱신해 재실행 — 모두 이전과 동일하게 정상 동작함을 확인(V4의 UI 변경이 V2/V3 로직에 회귀를 일으키지 않음)

---

## 2026-07-08 (7)

### 변경 (Changed)

- **AI Business OS CLI — 메뉴 런처(Menu Launcher) V3: 오류 복원력 강화 및 종료 안정화**: V2까지는 액션 함수 안에서 `await`로 감싸지 못한 콜백·타이머 등에서 발생한 예외(비동기로 지연되는 미처리 거부 등)가 메뉴 루프의 `try/catch`를 우회해 Node 기본 동작(`uncaughtException`/`unhandledRejection` 발생 시 프로세스 종료)으로 이어질 수 있는 경우가 있었음. `packages/cli/src/commands/menu/index.js`에 메뉴 루프가 실행되는 동안에만 유효한 `uncaughtException`/`unhandledRejection` 안전망을 추가해, 어떤 오류가 나도 즉시 로그로 남기고 메인 메뉴로 복귀하도록 강화(루프 밖의 단일 명령 실행, 예: `ai doctor`에는 영향 없음)
  - 메뉴 종료(`0` 선택) 시 `process.exit(0)`을 명시적으로 호출하도록 추가. `readline`이 매 질문마다 `process.stdin`을 flowing 모드로 전환해두는 특성상, 인터페이스를 다 닫아도 stdin 핸들이 이벤트 루프를 계속 붙잡아 실제 터미널에서는 "종료합니다" 메시지만 찍히고 셸로 돌아가지 못하는 경우가 있었음(테스트 중 실제로 재현)
  - `menu.json` 기반 구조·8개 기존 메뉴 항목·설정 파일만 수정해 메뉴를 추가/삭제하는 구조는 V2와 동일하게 유지(코드 변경 없음)

### 검증 (Verified)

- **오류 복원력**: `actions.js`의 함수를 일시적으로 몬키패치해 (1) 동기 예외를 던지는 액션, (2) `await`로 감싸지 못한 비동기 거부(미처리 rejection)를 발생시키는 액션을 각각 실행 — 두 경우 모두 프로세스가 죽지 않고 오류 메시지가 출력된 뒤 메인 메뉴로 정상 복귀했고, 이후 다른 정상 기능(환경 점검)도 이어서 정상 동작함을 확인
- **종료 안정성**: 위 수정 전에는 `0` 선택 후 종료 메시지만 출력되고 프로세스가 종료되지 않는 현상(child의 `exit` 이벤트가 발생하지 않음)을 실제로 재현 → `process.exit(0)` 추가 후 정상 종료 코드 `0`으로 프로세스가 종료됨을 확인
- **전체 기능 회귀 테스트**: 실제 스크래치 Git 저장소(원격 없음)에서 1(설치/업데이트 — 저장소 전용 파일 없음 안내), 5(UI Explorer), 6(Git 동기화 — 원격 없어 실패해도 안전 처리), 7(저장 및 업로드 — 커밋 성공, push는 원격 없어 실패하지만 크래시 없이 안전 처리), 8(설정 서브메뉴 진입/복귀) 전부 정상 동작 확인. 3(환경 점검)은 실제 저장소에서 정상 동작 재확인. `scripts/setup.ps1` 경로 탐색도 실제 저장소 기준으로 정상 확인(전체 재실행은 이전 세션에서 이미 검증되어 생략)

---

## 2026-07-08 (6)

### 변경 (Changed)

- **AI Business OS CLI — 메뉴 런처(Menu Launcher) V2: 메뉴 정의를 설정 파일로 분리**: V1(`packages/cli/src/commands/menu.js`)은 메뉴 8개 항목과 각 항목의 실행 로직이 하나의 파일에 배열(`MENU_ITEMS`)로 하드코딩되어 있어, 새 메뉴를 추가하려면 항상 이 파일을 수정해야 했다. V2에서는 "무엇을 보여줄지(메뉴 구성)"와 "어떻게 실행할지(핸들러 코드)"를 분리해, 기존 동작을 재사용하는 새 메뉴는 코드를 건드리지 않고 설정 파일만 수정해도 되도록 재구성
  - `packages/cli/src/config/menu.json`(신규) — 메뉴 제목·종료 키·8개 항목(key·icon·label·action)을 선언적으로 정의. 항목마다 `action`(핸들러 이름) 대신 `type: "shell"` + `command`를 지정하면 코드 추가 없이 임의의 셸 명령을 새 메뉴로 등록할 수 있음(실제 동작 검증 완료, 최종 커밋에는 8개 기존 항목만 유지)
  - `packages/cli/src/commands/menu/actions.js`(신규) — V1 `menu.js`에 있던 8개 핸들러 함수(install·devStart·healthCheck·claude·uiExplorer·gitSync·saveUpload·settings)를 그대로 옮기고, `menu.json`의 `action` 이름과 1:1 대응하는 registry 객체로 export
  - `packages/cli/src/commands/menu/index.js`(신규, 기존 `commands/menu.js` 대체) — `menu.json`을 읽어 메뉴를 출력하고 번호 입력을 받아 대응하는 핸들러(또는 셸 명령)를 실행하는 루프만 담당. 시작 시 `menu.json`의 모든 `action`이 `actions.js`에 실제로 존재하는지 검증해, 오타가 있으면 메뉴 실행 전에 어떤 항목·어떤 이름이 잘못됐는지 즉시 알려줌(예: `menu.json의 "설치 / 업데이트"(action: "nonExistentAction")에 해당하는 핸들러가 없습니다 ...`)
  - `packages/cli/src/commands/menu.js`(V1 파일) 삭제 — `bin/ai.js`의 `require("../src/commands/menu")`는 코드 변경 없이 새 폴더의 `index.js`로 자동 해석됨(Node의 디렉터리 require 규칙)

### 검증 (Verified)

- 실제 타이핑을 지연 시뮬레이션한 자동화 테스트로 V1과 동일한 메뉴 흐름(출력 → 3번 선택 → `doctor()` 실행 → 계속 대기 → 메뉴 복귀 → `0` 종료) 정상 동작 재확인
- **설정 파일만 수정해 메뉴 추가가 실제로 되는지 검증**: `menu.json`에 `type: "shell"` 항목(`9. 테스트 셸 명령`)을 임시로 추가해 코드 변경 없이 메뉴에 나타나고 실행(echo 명령 출력 확인)됨을 확인한 뒤 되돌림
- **잘못된 설정에 대한 방어 검증**: `menu.json`의 한 항목에 존재하지 않는 `action` 이름을 넣었을 때, 메뉴가 그려지기 전에 어떤 항목·어떤 이름이 잘못됐는지 명확한 에러 메시지로 안내하고 정상 종료됨을 확인한 뒤 원복

---

## 2026-07-08 (4)

### 수정 (Fixed)

- **`setup.ps1`이 "Installation Complete!"를 출력해도 실제로는 `ai.cmd`가 생성되지 않던 문제 수정**: 근본 원인은 `packages/cli/install.ps1` 20번째 줄의 `$ErrorActionPreference = "Stop"` — `npm install -g`가 stderr에 경고 한 줄(예: `npm warn using --force ...`)만 출력해도 PowerShell 5.1이 이를 즉시 종료 오류(NativeCommandError)로 승격시켜 스크립트가 `ai.cmd` shim 생성 확인 코드에 도달하기 전에 조용히 중단되고 있었음. `setup.ps1`은 이 중단을 감지하지 못하고 `Get-Command ai`(PATH 인식 여부)만으로 성공을 판정해 항상 "Installation Complete!"를 출력하던 것도 함께 원인이었음
  - `packages/cli/install.ps1` — `$ErrorActionPreference`를 `"Stop"`에서 `"Continue"`로 변경(스크립트는 예외가 아닌 `$LASTEXITCODE` 명시적 확인으로 성공 여부를 판단하므로 안전). `npm install -g`에 `--force` 추가(npm이 "up to date"로 오판해 shim 재생성을 건너뛰는 것 방지). shim이 여전히 없으면 `npm uninstall -g` 후 재설치하는 자동 복구 로직 추가. 전체 실패 시 `exit 1` 반환(기존엔 항상 exit 0)
  - `scripts/setup.ps1` — "AI CLI (ai 명령)" 항목을 `Get-Command ai` 단독 판정 대신, `npm config get prefix` + `Test-Path "<prefix>\ai.cmd"`로 파일 실존 여부를 직접 검사한 뒤에만 성공 처리하도록 변경

### 검증 (Verified)

- `ai.cmd`·`ai.ps1`·`ai` shim 파일을 실제로 삭제해 "새 PC" 상태를 재현한 뒤 `install.ps1` 단독 실행, `setup.ps1` 전체 실행 각각에 대해 수정 전 재현(조용한 중단, `ai.cmd` 미생성) → 수정 후 정상 생성(`Test-Path` → `True`, 종료 코드 0)까지 확인

---

## 2026-07-08 (5)

### 추가 (Added)

- **AI Business OS CLI — 메뉴 런처(Menu Launcher) V1 구현**: 명령어를 외우지 않고 `ai`만 입력하면 번호로 모든 기능을 실행할 수 있는 대화형 메뉴 신규 추가
  - `packages/cli/src/commands/menu.js`(신규) — 메뉴 항목을 `{ key, label, action }` 배열(`MENU_ITEMS`)로 정의해 새 메뉴 추가 시 함수 하나 + 배열 한 줄만 더하면 되는 구조. 1.설치/업데이트(`scripts/setup.ps1` 실행, 저장소 루트를 자동 탐색해 실행하고 없으면 안내 메시지) 2.개발 시작(기존 `devmode()` 그대로 재사용) 3.환경 점검(기존 `doctor()` 그대로 재사용) 4.Claude 실행(현재 폴더에서 `claude` 인터랙티브 실행) 5.UI Explorer(`http://localhost:3000/developer/ui-explorer` 열기) 6.Git 동기화(`git pull`) 7.저장 및 업로드(커밋 메시지 입력 → `git add -A` → commit → 확인 후 push) 8.설정(설정 폴더 경로 표시 및 열기) 0.종료
  - `packages/cli/bin/ai.js` — 인자 없이 `ai`만 입력하거나 `ai menu` 입력 시 메뉴가 실행되도록 연결(기존 `ai new`·`ai devmode`·`ai deploy`·`ai doctor`는 동작 변경 없이 그대로 유지), 도움말에 메뉴 안내 추가
  - **중복 제거 리팩터링**: `devmode.js`·`deploy.js`에 각각 중복 정의되어 있던 단일 질문용 `ask()`를 `packages/cli/src/lib/prompt.js`(신규)로, `devmode.js`의 `openBrowser()`를 `packages/cli/src/lib/system.js`(신규, `openInSystem()` — URL과 폴더 경로를 동일하게 처리)로 추출해 메뉴에서도 재사용. `packages/cli/src/lib/paths.js`(신규) — 현재 폴더 또는 Git 저장소 루트 기준으로 특정 저장소 전용 파일(`scripts/setup.ps1` 등)을 탐색하는 `findProjectFile()` 추가

### 검증 (Verified)

- `node bin/ai.js --help`로 도움말에 메뉴 안내 정상 출력 확인
- 실제 타이핑을 지연 시뮬레이션(각 입력 사이 0.5~1.5초 지연)한 자동화 테스트로 메뉴 전체 흐름(메뉴 출력 → 번호 선택 → 기존 `doctor()` 실행 → "계속하려면 Enter" 대기 → 메뉴로 복귀 → `0` 입력 시 정상 종료) End-to-End 확인. 한 번에 모든 입력을 몰아넣는 파이프 테스트에서만 나타나는 Node readline의 알려진 특성(순차 생성되는 readline 인터페이스가 버퍼링된 입력을 놓치는 현상)을 원인으로 확인했고, 실제 인터랙티브 사용(사람이 순차적으로 타이핑) 환경에서는 재현되지 않음을 확인

---

## 2026-07-08 (3)

### 수정 (Fixed)

- **PowerShell Profile로 열린 창(ai-business-os.ps1 정상 실행·배너 표시)에서도 `Get-Command ai`가 계속 실패하던 문제 수정**: `ai` CLI 자체는 정상 설치되어 있어도, PATH 레지스트리 등록이 **그 창이 열리기 전에** 다른 프로세스(install.ps1/setup.ps1)에서 이뤄졌다면 이미 실행 중이던 PowerShell 세션의 `$env:Path`에는 반영되지 않는다 — 새 창을 열지 않고 계속 쓰던 세션에서 흔히 발생하는 문제
  - `scripts/ai-business-os.ps1`에 자가 복구 로직 추가: 스크립트가 로드될 때(Profile을 통해 새 PowerShell 창을 열 때마다 실행됨) `ai` 명령이 현재 세션에서 인식되지 않으면, Machine+User 레지스트리에서 PATH를 다시 읽어 세션에 즉시 반영 — 사용자가 별도 조치를 하지 않아도 다음에 여는 창부터는 자동으로 해결됨
  - 시작 배너(`Show-AIBizBanner`)에 `ai CLI: 설치됨 (경로)` / `ai CLI: 미설치 - ... 실행 필요` 줄 추가 — 터미널을 열 때마다 `ai` 상태가 바로 보이므로 다음에 같은 문제가 생겨도 원인을 즉시 알 수 있음

### 검증 (Verified)

- 안전한 발췌본(exit-hook 등록 이전 구간만) dot-source 방식으로 재현 테스트: 현재 세션의 `$env:Path`에서만 npm 전역 경로를 제거해 "이미 열려 있던 창" 상태를 만든 뒤(레지스트리는 건드리지 않음) `ai` 인식 실패를 먼저 확인 → 자가 복구 로직 실행 후 `ai` 인식 성공, 배너에 `ai CLI: 설치됨 (...)` 표시까지 확인
- 전체 스크립트 구문 검사(`Parser]::ParseFile`) 통과, UTF-8 BOM 유지 확인

---

## 2026-07-08 (2)

### 수정 (Fixed)

- **`setup.ps1` 실행 후에도 `Get-Command ai`가 실패하던 문제 수정**: 사용자가 "설치"로 실행한 것이 `packages/cli/install.ps1`(신규 `ai` 전역 CLI 설치 스크립트)가 아니라 `scripts/setup.ps1`(이 저장소 전용, PowerShell 프로필에 `devmode`/`health` 등을 연결하는 기존 스크립트)이었음을 확인. `setup.ps1`은 "Installation Complete!"를 출력하지만 애초에 `ai` CLI를 전혀 설치하지 않는 별개의 스크립트였음 — 두 설치 스크립트가 이름 때문에 혼동되고 있었음
  - `setup.ps1`에 8번째 단계 "AI CLI (ai 명령)" 추가 — `packages/cli/install.ps1`을 직접 호출해 전역 `ai` 명령을 실제로 설치하고, 완료 후 `Get-Command ai`로 재검증해 결과 테이블에 포함. 어느 설치 스크립트를 먼저 실행하더라도 최종적으로 `ai` 명령이 설치되도록 함
  - 스크립트 상단 설명과 "Next Step" 안내를 `ai doctor`/`ai devmode` 중심으로 갱신, 기존 `health`/`startday`(이 저장소 전용)는 별도로 구분 표기

### 검증 (Verified)

- 이전과 동일한 방법으로 "새 PC" 상태 재현(레지스트리 User PATH에서 npm 전역 경로 임시 제거, 사전 백업) 후 `setup.ps1`을 직접 실행 — 결과 테이블에 `✔ AI CLI (ai 명령)` 표시, "Installation Complete!" 출력 확인
- 스크립트 종료 직후 레지스트리(`[Environment]::GetEnvironmentVariable("Path","User")`, 프로세스 캐시가 아닌 실제 저장값)에 npm 전역 경로가 영구 등록됐음을 확인
- 세션 PATH 갱신 후 사용자가 보고한 것과 동일한 명령을 실행 — `Get-Command ai`(정상 조회), `ai --help`(정상 출력) 모두 확인

---

## 2026-07-08

### 수정 (Fixed)

- **`install.ps1`이 새 컴퓨터에서 `ai` 명령을 PATH에 영구 등록하지 못하던 문제 수정**: 사용자가 실제 새 PC에서 설치 후 `Get-Command ai`/`where.exe ai`가 모두 실패한다고 보고. 원인은 기존 `Update-SessionPath`가 **현재 세션의 `$env:Path`만** 갱신하고 레지스트리(`HKCU\Environment`)에는 아무것도 쓰지 않았던 것 — Node.js를 새로 설치한 환경에서 npm 전역 prefix(`%AppData%\Roaming\npm`)가 애초에 영구 PATH에 등록되어 있지 않으면, 설치 스크립트가 끝나고 새 터미널을 열어도 `ai`가 인식되지 않았음
  - `Add-ToUserPath` 함수 신규 추가 — `npm config get prefix`로 실제 npm 전역 설치 위치를 **가정하지 않고 직접 조회**한 뒤, 사용자 PATH(레지스트리, 영구 반영)에 없으면 추가. 이미 있으면 중복 추가하지 않음
  - `npm install -g`가 실패하면(관리자 권한이 필요한 위치를 가리키는 경우 등) 사용자 전용 npm prefix(`%LOCALAPPDATA%\ai-business-os\npm-global`)로 전환해 자동 재시도
  - `npm install -g` 성공 여부 판정 로직도 함께 수정 — 기존에는 `2>&1 | ForEach-Object {...}`로 출력을 파이프한 뒤 `$LASTEXITCODE`를 읽어 값이 유실될 수 있었음. 네이티브 호출 직후 즉시 `$LASTEXITCODE`를 캡처하도록 변경
  - 설치 마지막 단계에서 `Get-Command`(PATH 조회, 세션에 따라 달라질 수 있음)만이 아니라 `ai.cmd` 파일이 실제로 디스크에 존재하는지, 그 전체 경로로 `ai --help`/`ai doctor`를 직접 실행했을 때 정상 동작하는지까지 증거 기반으로 검증하도록 변경

### 검증 (Verified)

- 실제 재현 후 수정: 이 개발 PC의 사용자 PATH(레지스트리)에서 npm 전역 prefix 항목을 임시로 제거해(`[Environment]::SetEnvironmentVariable` 직접 조작, 사전에 원본 값 백업) "새 PC에 Node.js는 있지만 npm 전역 경로가 PATH에 없는" 상태를 실제로 재현
- 그 상태에서 `install.ps1`을 재실행 — `사용자 PATH 등록 ... (새로 추가함)` 로그로 실제 추가 동작을 확인하고, 스크립트 종료 직후 레지스트리를 다시 읽어(`[Environment]::GetEnvironmentVariable("Path","User")`, 프로세스에 캐시된 값이 아닌 실제 저장값) npm prefix가 영구적으로 포함됐음을 확인 — 새로 여는 터미널에서도 정상 동작할 근거 확보
- `ai --help`·`ai doctor`가 설치 스크립트 내에서 전체 경로 직접 실행으로 정상 출력됨을 확인

---

## 2026-07-07 (3)

### 추가 (Added)

- **AI Business OS CLI 설치 완결(원커맨드 설치)**: `packages/cli/install.ps1`을 Node.js/npm만 확인하던 기존 버전에서, Git·Node.js·VS Code까지 winget으로 자동 설치 시도하는 전체 설치 스크립트로 확장. `packages/cli/Setup.cmd`(더블클릭 실행기, 관리자 권한 불필요) 신규 추가 — "Setup.exe" 요청에 대해 컴파일된 MSI/EXE 대신 더블클릭 가능한 배치 런처로 대응(README에 이 선택을 명시)
  - 설치 스크립트가 winget install 직후 `$env:Path`를 Machine+User 레지스트리에서 다시 읽어 **현재 세션에 즉시 반영** — 새 터미널을 열지 않아도 이어서 `ai` 명령을 바로 사용 가능
  - 설치 마지막 단계에서 방금 설치한 `ai` 자신으로 `ai doctor`를 실행해 최종 점검 결과를 보여줌 — "설치 후 devmode 바로 실행 가능" 상태를 설치 스크립트 스스로 증명
  - 소요 시간 표시(초 단위) 추가
  - README에 "AI Business OS CLI 설치" 섹션 신규 작성 — Setup.cmd/install.ps1 두 가지 설치 경로, 설치 스크립트가 수행하는 단계, `ai doctor`/`ai new`/`ai devmode` 사용법, 제거 방법 기재

### 수정 (Fixed)

- `install.ps1`이 UTF-8 BOM 없이 저장되어 있어 Windows PowerShell 5.1에서 한글 문자열이 깨져 표시되던 문제 발견 및 수정 — 기존 `scripts/ai-business-os.ps1`·`scripts/setup.ps1`과 동일하게 UTF-8 BOM으로 재저장. 스크립트 안에서 `[Console]::OutputEncoding`을 UTF-8로 맞추는 것만으로는 해결되지 않고(콘솔 출력 인코딩과 스크립트 소스 파일 자체를 읽는 인코딩은 별개 문제), 파일 자체의 BOM이 원인이었음을 실제 재현 후 확인

### 검증 (Verified)

- 격리된 PowerShell 프로세스(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File install.ps1`)로 설치 스크립트 전체를 처음부터 끝까지 실제 실행 — Git·Node.js·npm·VS Code 확인, `npm install -g` 전역 설치, 세션 내 PATH 즉시 갱신, 마지막 `ai doctor` 임베디드 실행까지 전 구간 정상 동작 확인(환경에 이미 도구가 설치되어 있어 winget 자동 설치 분기 자체는 조건 검증만 하고 실제 설치 실행까지는 재현하지 않음 — 정직하게 한계로 기록)
- BOM 수정 전/후 동일한 스크립트를 재실행해 한글 깨짐이 실제로 해결됨을 화면 출력으로 직접 대조 확인

## 2026-07-07 (2)

### 추가 (Added)

- **AI Business OS 전역 CLI (`packages/cli`, `@cnbiz/ai-business-os-cli`, `ai` 명령) 신규 구현**: 기존 `devmode`는 ai-web-master 저장소에 PowerShell 프로필이 연결되어 있어야만 동작하는 프로젝트 전용 기능이었음을 확인하고(프로젝트 레지스트리·Visual Editor 공유 패키지가 모두 저장소 내부 경로에 고정), 어떤 컴퓨터·어떤 프로젝트에서도 동작하는 Node.js 기반 전역 CLI로 새로 구현
  - `ai new` — 새 프로젝트 스캐폴딩(package.json·README·git init) 후 전역 레지스트리(`~/.ai-business-os/projects.json`, 특정 저장소가 아닌 사용자 홈 기준)에 등록
  - `ai devmode` — VS Code 열기 + 새 터미널 창에서 `npm run dev`(포트 자동 감지) + 브라우저 미리보기 + Git 상태 + Claude Code 준비 확인 + Visual Editor(@cnbiz/dev-inspector) 자동 연결. 등록된 프로젝트가 없으면 현재 폴더를 대상으로 동작(`--path`/`--name` 옵션 지원)
  - `ai deploy` — 브랜치 확인 → 미커밋 변경사항 검사 → 확인 후 push
  - `ai doctor` — Git·Node·npm·VS Code·Claude Code 설치 여부 및 버전, 전역 설정 디렉터리 상태 점검
  - Visual Editor 자동 연결 로직은 `scripts/ai-business-os.ps1`의 `Install-AIBizDevInspector`를 Node.js로 포팅(`packages/cli/src/lib/devInspectorInstall.js`), `@cnbiz/dev-inspector` 공유 패키지 소스를 `packages/cli/vendor/dev-inspector`에 물리적으로 복사해 번들 — CLI가 어느 컴퓨터에 설치되든 ai-web-master 저장소가 로컬에 없어도 동작
  - `packages/cli/install.ps1` — Node.js/npm 확인 후 `npm install -g`로 전역 설치하는 Windows 설치 스크립트(관리자 권한 불필요, MSI/EXE 아님)
  - 기존 `scripts/ai-business-os.ps1`의 `devmode`(PowerShell 프로필 기반)는 그대로 유지 — 저장소 전용 워크플로가 필요한 기존 사용자를 위해 남겨두고, 함수 상단에 전역 CLI로의 안내 주석만 추가

### 검증 (Verified)

- `npm link`로 `ai` 명령을 전역 등록 후, ai-web-master와 무관한 디렉터리(`C:\Users\CNBIZ`)에서 `ai doctor` 실행 확인 — Git·Node·npm·VS Code·Claude Code 전부 정상 감지
- `ai new`로 ai-web-master 외부(scratchpad)에 완전히 새 프로젝트 생성 → 전역 레지스트리 등록 확인
- 격리된 Next.js 형태 fixture 프로젝트에 대해 `ai devmode --path`를 실제로 실행 — Visual Editor 자동 연결(npm install로 `packages/cli/vendor/dev-inspector`를 `file:` 의존성으로 연결, API 라우트 3개 생성, `babel.config.js` 생성, `next.config.ts`에 `transpilePackages` 추가, `app/layout.tsx`에 `<DevInspectorOverlay />` 삽입) 전부 파일 diff로 확인, 재실행 시 멱등하게 건너뜀을 확인. VS Code 실제 실행, Git 상태·Claude Code 준비 확인까지 전 구간 정상 동작 확인
- 버그 수정: Windows에서 `npm.cmd`/`code.cmd`처럼 셸 스크립트로 배포되는 명령은 `shell:true` 없이 `spawnSync`하면 `EINVAL`로 실패함을 발견해 수정. `git init` 직후(커밋이 하나도 없는 상태)에는 `git rev-parse --abbrev-ref HEAD`가 실패해 브랜치를 "Git 저장소가 아님"으로 잘못 표시하던 문제를 `git symbolic-ref --short HEAD` fallback으로 수정 — `ai new` 직후 `ai devmode`를 실행하는 실제 흐름에서 발생하는 문제였음
- 루트(Development OS) `npx tsc --noEmit`·`npm run lint` 통과, 회귀 없음 확인

## 2026-07-07

### 변경 (Changed)

- **`health` 명령 전면 업그레이드**: `scripts/ai-business-os.ps1`의 `health` 함수를 새 PC에서도 한 번에 개발 환경 전체를 점검할 수 있도록 재작성. Development Tools(Git·VS Code·Node.js·npm·Claude Code 버전 확인), Environment(PowerShell 버전·Profile 연결·PATH·Project Root·Git Repository), AI Business OS(CURRENT_CONTEXT.md·WORK_HISTORY.md·sessions 폴더·startday/endday/exit/health 명령 등록 여부), Git(현재 브랜치·Working Tree 상태) 4개 섹션으로 구성하고 각 항목을 ✅/❌로 출력. 실패 항목은 원인과 해결 방법을 함께 출력, 마지막에 `Overall Status : PASS/FAIL` 요약 추가. 공용 출력 헬퍼 `Write-AIBizHealthLine` 신규 추가. 기존 `-Full`(lint 실행) 옵션은 유지

### 검증 (Verified)

- PowerShell에서 `. scripts/ai-business-os.ps1; health` 1회 실행 — Git·VS Code·Node.js·npm·Claude Code·PowerShell·Profile·PATH·Project Root·Git Repository·CURRENT_CONTEXT·WORK_HISTORY·Sessions·startday·endday·exit·health 전 항목 ✅, `Overall Status : PASS` 정상 출력 확인. 세션 종료 시 exit 훅이 자동 실행되어 변경사항 1건을 감지했으나 비대화형 실행이라 커밋/푸시 없이 정상 종료됨을 `git status`로 재확인(오작동 아님)

---

## 2026-07-06

### 추가 (Added)

- **`/endday` 슬래시 명령 구현**: `.claude/commands/endday.md` 신규 작성. Claude Code 전용 프로젝트 종료 명령으로, Git 작업(add/commit/push)은 수행하지 않고 `docs/09_WORK_HISTORY/`(CURRENT_CONTEXT.md·WORK_HISTORY.md·sessions/MM-DD.md) 문서 정리와 내일 TODO 생성, 읽기 전용 Health Check만 수행하도록 범위를 분리. Git 작업은 기존 PowerShell `exit`(`scripts/ai-business-os.ps1`)가 전담하는 역할 분리 유지
- **`startday` 명령 재구현 (PowerShell)**: `scripts/ai-business-os.ps1`의 `startday`를 기존 `sync`+`health`+WBS 요약 방식에서 `docs/09_WORK_HISTORY/CURRENT_CONTEXT.md`와 가장 최근 `sessions/MM-DD.md`를 읽어 Project·Current Status·Yesterday(최근 완료 작업)·Today's Priority(다음 작업)·Health Check(문서 존재 여부)를 출력하는 방식으로 교체. 마크다운 섹션 추출용 `Get-AIBizMarkdownSection` 헬퍼 함수 신규 추가. Git Commit/Push는 수행하지 않음
- **`setup.ps1` 신규 구현**: `scripts/setup.ps1` 신규 작성 — 새 PC에서 1회 실행으로 AI Business OS 개발 환경을 자동 구성. PowerShell Profile 확인·생성 → `ai-business-os.ps1` 연결(중복 연결 방지) → startday/endday/health/sync/exit 명령 등록 확인(정적 텍스트 검사, 부작용 없음) → 프로젝트 폴더·Git 저장소 확인 → Git 설치 확인 → Claude Code 설치 확인 → PATH(git/node/npm) 확인 → 8단계 결과를 Health Check로 요약 출력. Git Commit/Push는 수행하지 않음

### 변경 (Changed)

- **`docs/09_BUILD_LOG` 폐기, `docs/09_WORK_HISTORY`를 "09" 슬롯 공식 구조로 확정**: `docs/09_BUILD_LOG/README.md`(이전 세션에서 이미 삭제되어 uncommitted 상태였음) 삭제를 확정하고, 프로젝트 전체에서 `09_BUILD_LOG` 참조를 `09_WORK_HISTORY`로 갱신 — `README.md`, `src/README.md`, `scripts/README.md`, `docs/05_AI/{Builder,Reviewer,Documenter,skills/README}.md`, `docs/06_TEMPLATES/{feature,bug}-template.md`, `docs/08_PLANS/001-phase1-mvp.md`, `docs/00_COMPANY/DOCUMENT_INDEX.md`(섹션 11을 Work History 구성 파일 기준으로 재작성). `docs/09_WORK_HISTORY/README.md`는 예전 Build Log 설명이 그대로 남아있던 것을 확인하고 실제 Work History 구조(CURRENT_CONTEXT.md·WORK_HISTORY.md·sessions/, startday/`/endday` 흐름)에 맞게 재작성
- **`setup.ps1`/`ai-business-os.ps1` 프로젝트 루트 하드코딩 제거**: 두 스크립트의 `$script:AIBizOSRoot = "D:\ai-web-master"`를 `$PSScriptRoot`(스크립트 자신의 실제 위치) 기준 `(Resolve-Path (Join-Path $PSScriptRoot "..")).Path`로 교체 — `scripts/`의 상위 폴더를 프로젝트 루트로 자동 계산하므로 어느 경로에 Git Clone해도 동일하게 동작. `setup.ps1`이 Profile에 연결하는 `ai-business-os.ps1` 경로도 `$PSScriptRoot` 기준으로 계산
- **`setup.ps1` 출력을 "AI Business OS Installer v1.0" 형식으로 재구성**: Project Root / PowerShell Profile / Git / Claude Code / Commands Registered / Dynamic Root Detection / Health Check 7개 항목의 ✔/✘ 요약과 "Installation Complete! → Next Step(health/startday)" 출력으로 정리. 다른 경로에 클론한 상황을 시뮬레이션해 전 항목 PASS를 재검증(테스트 후 실제 PowerShell Profile은 백업본으로 원상복구)

---

## 2026-07-05

### 추가 (Added)

- **CNBIZ Website v2 — sitemap.xml·robots.txt 신규 구현**: 루트 프로젝트(Development OS)와 별개로 `apps/cnbiz-web`(cnbiz.kr)에는 sitemap·robots가 없던 것을 확인하고 신규 추가
  - `apps/cnbiz-web/app/sitemap.ts`(신규) — Base URL `https://cnbiz.kr`, 5개 공개 페이지(`/`·`/about`·`/services`·`/portfolio`·`/contact`)에 `changeFrequency`·`priority` 지정
  - `apps/cnbiz-web/app/robots.ts`(신규) — 전체 크롤러 허용(`/login`·`/signup`·`/admin` 등 비공개 라우트가 이 앱에는 존재하지 않아 disallow 규칙 없음), sitemap 경로 명시

### 검증 (Verified)

- `apps/cnbiz-web` `npm run build` 통과, `/sitemap.xml`·`/robots.txt` 정적 라우트로 생성됨을 확인
- `next start`로 로컬 프로덕션 서버 실행 후 `curl`로 XML/텍스트 응답 직접 확인
- `feat/cnbiz-web-sitemap` 브랜치로 커밋·푸시 후 `main`에 머지·푸시(Vercel Git 연동으로 자동 배포). 배포 완료 후 `https://cnbiz.kr/sitemap.xml` 실제 프로덕션 응답을 확인 — `cnbiz.kr` → `www.cnbiz.kr` 308 리다이렉트 후 200과 함께 5개 URL이 포함된 유효한 XML을 반환함을 확인

---

## 2026-07-05 (2)

### 추가 (Added)

- **CNBIZ Website v2 — Google Analytics 4 연동**: `apps/cnbiz-web`에 `@next/third-parties`의 `GoogleAnalytics` 컴포넌트로 GA4 연동. 개발 환경(`next dev`)에서는 로드되지 않도록 `NODE_ENV === "production"` 및 측정 ID 존재 여부로 게이팅
  - `apps/cnbiz-web/package.json` — `@next/third-parties` 의존성 추가
  - `apps/cnbiz-web/app/layout.tsx` — 루트 레이아웃에 `<GoogleAnalytics gaId={...} />` 조건부 렌더링 추가
  - `apps/cnbiz-web/.env.example` — `NEXT_PUBLIC_GA_MEASUREMENT_ID` 템플릿 항목 추가(값 없음)
  - `apps/cnbiz-web/.env.local`(machine-local, git 미추적) — 실제 측정 ID(`G-HF43CX4DP5`) 설정

### 검증 (Verified)

- `apps/cnbiz-web` `npm run build` 통과. 프로덕션 빌드 HTML에 `googletagmanager.com/gtag/js?id=G-HF43CX4DP5` 포함 확인, `next dev`에서는 GA 스크립트가 로드되지 않음을 확인(production-only 게이팅 정상 동작)
- `main` 병합·push 후 Vercel 자동 배포. 최초 배포 시 `NEXT_PUBLIC_GA_MEASUREMENT_ID`가 Vercel 환경 변수에 없어 프로덕션에 GA 스크립트가 반영되지 않음을 확인 — 사용자가 Vercel 프로젝트 설정에 해당 환경 변수를 추가하고 재배포
- 재배포 후 `https://cnbiz.kr/`에서 GA 스크립트(`gtag.js?id=G-HF43CX4DP5`)가 정상 포함됨을 확인. `/`·`/about`·`/services`·`/portfolio`·`/contact`·`/sitemap.xml`·`/robots.txt` 전체 200 응답 확인

---

## 2026-07-05 (3)

### 추가 (Added)

- **AI Business OS — Company 표준 문서 신설**: `docs/00_COMPANY/`에 회사 운영체계 문서 3종 신규 작성
  - `ORGANIZATION.md` — 조직도, 역할 디렉터리, 의사결정 권한(RACI), 에스컬레이션 경로, 성장 모델
  - `COMPANY_POLICY.md` — 운영 원칙, 승인 권한 매트릭스, 엔지니어링·보안·클라이언트·문서화 정책
  - `DOCUMENT_INDEX.md` — 저장소 전체 문서 마스터 인덱스(00~99 폴더 전수), 인덱스 유지 규칙
- **AI Business OS — `docs/05_AI` 폴더 확장**: 에이전트 역할 분리·토큰 최적화·실행 오케스트레이션·프롬프트 표준을 다루는 문서 4종 신규 작성
  - `AGENTS.md` — AI 에이전트 실행 레지스트리(호출 방식·상태), 루트 `AGENTS.md`·`ORGANIZATION.md`와 스코프 구분 명시
  - `TOKEN_POLICY.md` — 파일 접근·컨텍스트 관리·서브 에이전트 위임·출력 절제 등 토큰 최적화 정책
  - `WORKFLOW.md` — 에이전트 실행 트리거·핸드오프 프로토콜·에스컬레이션(문서 라이프사이클과 구분된 실행 메커니즘)
  - `PROMPTS.md` — 역할별 호출 프롬프트 템플릿, Component ID 기반 UI 프롬프트 규칙, 토큰 효율적 프롬프팅 가이드
  - `DOCUMENT_INDEX.md`의 05_AI 섹션에 위 4종 등록(갱신)

### 변경 (Changed)

- **문서 위치 정리**: `REQUEST.md`를 `docs/00_COMPANY/`에서 `docs/01_PMO/`로 이동(PMO 문서로 재분류), 참조 링크(`apps/cnbiz-web/REQUEST.md` 6번째 줄) 1건 수정
- **루트 Markdown 정리 마무리**: 이전 세션에서 진행되던 루트→`docs/` 재편 작업 중 누락되어 있던 `agents/README.md`→`docs/05_AI/README.md`, `templates/README.md`→`docs/06_TEMPLATES/README.md` 이동 완료, 빈 폴더(`agents/`, `templates/`) 삭제, 루트 `README.md`의 잔존 링크 2건(`@AI_RULES.md` 경로, `templates/` 경로) 수정

---

## 2026-07-04 (13)

### 검증 (Verified)

- **CNBIZ Website v2 — Contact 이메일 실제 발송 확인**: 사용자가 발급한 실제 Resend API 키로 `apps/cnbiz-web/.env.local`(machine-local, git 미추적)을 구성하고 실제 발송을 검증
  - 최초 `CONTACT_EMAIL_FROM`을 개인 Gmail 주소로 설정했을 때 Resend가 403(도메인 미검증)으로 거부함을 확인 — Gmail 등 일반 웹메일 도메인은 발신 도메인으로 검증이 불가능하므로, 실제 도메인(`cnbiz.kr`) 검증 전까지는 Resend 기본 샌드박스 발신 주소(`onboarding@resend.dev`)를 사용하도록 조정
  - 조정 후 실제 이메일이 수신 주소로 정상 도착함을 사용자가 직접 확인
  - 유효성 검사(400)·honeypot(200, 저장·발송 모두 생략)가 실제 이메일 설정이 활성화된 상태에서도 동일하게 정상 동작함을 재확인
  - `apps/cnbiz-web` `npm run lint`·`npm run build` 통과, Playwright로 `/`·`/about`·`/services`·`/portfolio` 전 페이지 콘솔 에러 없이 정상 로드됨을 최종 확인

### 수정 (Fixed)

- **자격 증명 관리 실수 수정**: 실제 Resend API 키·수신/발신 이메일 주소가 git으로 추적되는 `apps/cnbiz-web/.env.example`(템플릿 파일)에 잘못 입력된 것을 발견. 아직 커밋·스테이징되지 않은 상태(untracked)임을 `git status`로 확인해 git 이력에는 노출되지 않았음을 확인. 값을 git 미추적 파일인 `apps/cnbiz-web/.env.local`로 옮기고 `.env.example`은 값이 비어있는 템플릿 상태로 복원

---

## 2026-07-04 (12)

### 추가 (Added)

- **CNBIZ Website v2 — Contact API 스팸 방지**: 이메일 발송 전 단계 검증 강화 목적으로 honeypot·요청 빈도 제한 추가
  - `apps/cnbiz-web/lib/contact/spam.ts`(신규) — `isHoneypotFilled()`(봇이 채우는 숨김 필드 `company` 감지 시 저장·발송 없이 성공 응답만 반환해 봇에게 탐지 사실을 알리지 않음), `isRateLimited()`(IP당 10분에 5회, 단일 인스턴스 메모리 기반 — 다중 인스턴스 확장 시 Redis 등 공유 저장소로 교체 필요), `getClientIp()`
  - `apps/cnbiz-web/app/api/contact/route.ts` — honeypot·rate limit 검사를 유효성 검사보다 먼저 수행하도록 연결(요청 429 응답 추가)
  - `apps/cnbiz-web/components/sections/ContactForm.tsx` — 화면에 보이지 않는 honeypot 필드(`company`) 추가, `aria-hidden`·`tabIndex={-1}`로 실제 사용자·키보드 이용자에게는 노출되지 않음

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- **실패 처리 검증**: 의도적으로 잘못된 `RESEND_API_KEY`로 실제 Resend API에 요청해 401 응답을 실제로 받았고, `notifyContactSubmission()`이 이를 catch하여 로그만 남기고 예외를 전파하지 않음을 확인 — API는 200을 반환했고 제출 내역은 로컬에 정상 저장됨(검증 후 테스트 키·데이터 제거)
- **스팸 방지 검증**: honeypot(`company`) 필드를 채운 요청은 200을 반환하되 로컬 저장·이메일 발송 모두 건너뜀을 확인. 동일 IP로 연속 요청 시 5번째 요청부터 429와 함께 차단됨을 확인(검증 후 서버 재시작으로 메모리 상태·테스트 데이터 초기화)
- **유효성 검사 재확인**: 필수값 누락·잘못된 이메일 형식 요청이 여전히 400과 필드별 오류를 반환함을 확인
- Playwright로 `/contact`에서 실제 폼 제출 최종 확인 — 성공 상태 UI 정상 표시, 한글 데이터가 깨지지 않고 정상 저장됨을 확인(콘솔 에러는 파비콘 404 1건뿐)
- **미완료 항목(사용자 확인 필요)**: 실제 Resend API 키·실제 수신/발신 이메일 주소가 없어 실제 이메일 발송 성공 여부는 검증하지 못함. 개발 환경 배포 대상(호스팅 플랫폼)도 아직 확정되지 않음 — 아래 메시지로 확인 요청

---

## 2026-07-04 (11)

### 추가 (Added)

- **CNBIZ Website v2 — Contact 이메일 알림 연동**: 새 npm 패키지 설치 없이 `fetch` 기반 HTTP 호출로 Resend 이메일 발송을 구현. 환경 변수로만 동작하며 자격 증명은 코드에 하드코딩하지 않음, 제공자 교체가 쉽도록 인터페이스로 분리
  - `apps/cnbiz-web/lib/contact/email/types.ts` — `EmailProvider` 인터페이스(`send()`)
  - `apps/cnbiz-web/lib/contact/email/providers/resend.ts` — Resend REST API(`fetch`) 기반 구현
  - `apps/cnbiz-web/lib/contact/email/providers/noop.ts` — 제공자 미설정/자격 증명 누락 시 발송을 건너뛰는 fallback(로컬 저장은 `lib/contact/store.ts`에서 이미 항상 수행되므로 제출 자체는 유실되지 않음)
  - `apps/cnbiz-web/lib/contact/email/index.ts` — `CONTACT_EMAIL_PROVIDER` 값에 따라 제공자를 선택(현재 `resend`만 지원, 새 제공자는 `providers/`에 파일 추가 + `switch` 분기 추가만으로 확장 가능)
  - `apps/cnbiz-web/lib/contact/notify.ts` — no-op 스텁을 실제 발송 로직으로 교체. `CONTACT_EMAIL_TO`/`CONTACT_EMAIL_FROM` 미설정 또는 발송 실패 시에도 예외를 던지지 않고 경고만 로그(문의 접수 자체는 항상 로컬 저장을 통해 유지됨)
  - `apps/cnbiz-web/.env.example`(신규) — `CONTACT_EMAIL_PROVIDER`·`CONTACT_EMAIL_TO`·`CONTACT_EMAIL_FROM`·`RESEND_API_KEY` (전부 값 없이 키만 기재)
  - `.gitignore` — `!.env.example` 예외 추가(기존 `.env*` 규칙이 `.env.example`까지 무시하고 있던 문제 수정, `.env.example`만 커밋되도록)

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/contact`에서 이메일 환경 변수가 전혀 설정되지 않은 현재 개발 환경 기준으로 제출 테스트 — 성공 상태 UI 정상 표시, 로컬 `contact-submissions.json`에 정상 기록됨을 확인, 서버 로그에 `[contact-email] CONTACT_EMAIL_TO/CONTACT_EMAIL_FROM not set, skipping email notification` 경고만 출력되고 요청은 200으로 정상 종료됨을 확인(실제 Resend API 키가 없어 발송 자체는 테스트하지 못함 — 배포 전 실제 키로 별도 검증 필요)
- 콘솔 에러는 파비콘 404(로고 미수령으로 인한 기존 예상 상태) 1건만 존재

---

## 2026-07-04 (10)

### 추가 (Added)

- **CNBIZ Website v2 — Contact API 구현 (`POST /api/contact`)**: 이메일 발송 없이 서버 검증·로컬 저장까지만 구현. `lib/workspaces/registry.ts`(fs 기반 JSON 저장)와 동일한 패턴을 `apps/cnbiz-web`에 적용
  - `apps/cnbiz-web/lib/contact/types.ts` — `ContactSubmissionInput`·`ContactSubmissionRecord` 타입
  - `apps/cnbiz-web/lib/contact/validate.ts` — 클라이언트(`ContactForm.tsx`)와 동일한 규칙(필수값·이메일·연락처 형식)으로 서버 측 재검증
  - `apps/cnbiz-web/lib/contact/store.ts` — `apps/cnbiz-web/lib/data/contact-submissions.json`(machine-local, `.gitignore` 처리)에 제출 내역 append 저장
  - `apps/cnbiz-web/lib/contact/notify.ts` — 이메일 발송은 아직 구현하지 않고, 추후 이메일 서비스(Resend·SES 등)를 연결할 수 있도록 시그니처만 갖춘 no-op 함수로 구조화(사용자 승인 전까지 실제 발송 없음)
  - `apps/cnbiz-web/app/api/contact/route.ts`(신규) — 요청 파싱 실패·유효성 오류 시 400과 필드별 오류 메시지 반환, 정상 시 로컬 저장 후 200 반환
  - `.gitignore` — `apps/cnbiz-web/lib/data/` 추가

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과(`/api/contact`가 동적 라우트로 정상 생성됨을 확인)
- Playwright로 `/contact`에서 유효한 값 제출 → 성공 상태 UI("문의가 접수되었습니다") 표시 확인, `contact-submissions.json`에 실제로 기록됨을 확인(테스트 데이터는 확인 후 초기화)
- `curl`로 빈 값·잘못된 이메일/연락처를 담은 요청을 직접 전송해 클라이언트를 우회해도 서버가 400과 필드별 오류 메시지를 반환함을 확인
- 콘솔 에러는 파비콘 404(로고 미수령으로 인한 기존 예상 상태) 1건만 존재

---

## 2026-07-04 (9)

### 추가 (Added)

- **CNBIZ Website v2 — Contact(문의하기) 페이지 UI 구현**: `apps/cnbiz-web`에 문의하기 페이지 신규 구현. REQUEST.md v2 8번(Contact Information)에서 전화번호·이메일·주소·운영 시간이 전부 TODO 상태임을 확인하고, 지어내는 대신 각 항목에 명시적 "TODO" 배지를 표시. 문의 응답 정책(영업일 기준 24시간 이내 답변)은 이미 Services·FAQ에서 확정 사용 중인 문구라 그대로 재사용. 오시는 길은 실제 위치·지도 연동 여부(카카오맵/구글맵)가 미정이라 지도 대신 placeholder 박스로 대체
  - `apps/cnbiz-web/components/sections/ContactHeroSection.tsx`(신규)
  - `apps/cnbiz-web/components/sections/ContactFormSection.tsx`·`ContactForm.tsx`(신규, Client Component) — 이름·연락처·이메일·문의 내용 4개 필드, 클라이언트 유효성 검사(필수값·이메일·연락처 형식), idle/submitting/success/error 상태 UI. `/api/contact`로 POST하도록 미리 연결하되 라우트는 아직 만들지 않아 현재는 항상 오류 상태 UI로 정상 처리됨(API 구현은 사용자 승인 후 별도 진행)
  - `apps/cnbiz-web/components/sections/ContactInfoSection.tsx`(신규) — 전화번호·이메일·주소·운영 시간 TODO 배지, 문의 응답 정책(확정), 지도 placeholder
  - `apps/cnbiz-web/app/contact/page.tsx`(신규) — ContactHero→ContactForm→ContactInfo 순으로 조합, Metadata 적용

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/contact` 렌더링 확인 — TODO 배지·응답 정책·지도 placeholder 정상 표시. 빈 폼 제출 시 4개 필드 유효성 오류 메시지 정상 표시, 유효한 값 입력 후 제출 시 `/api/contact` 부재로 인한 오류 상태 UI가 의도대로 표시됨을 확인. 콘솔 에러는 파비콘 404(로고 미수령으로 인한 기존 예상 상태) 1건만 존재

---

## 2026-07-04 (8)

### 추가 (Added)

- **CNBIZ Website v2 — Home 페이지 FAQ 섹션 추가**: FAQ 전용 라우트 없이 홈(`/`) 페이지 ServicesOverview와 CTA 사이에 아코디언 형태로 추가(사용자 확인 후 진행). REQUEST.md v2 14번(FAQ) 5개 질문 중 답변이 검증된 3개(진행 절차·제공 서비스·견적 문의)는 그대로 사용. 유지보수 지원 여부는 이미 확정된 Services 도입 프로세스 05단계("오픈 이후에도 운영·유지보수를 통해 안정적인 서비스를 지원") 문구를 재사용해 답변. 소규모 기업 의뢰 가능 여부는 확정된 사실이 없어 특정 규모·정책을 지어내지 않고 "상담을 통해 함께 결정한다"는 일반적인 문구로 답변
  - `apps/cnbiz-web/components/sections/FAQSection.tsx`(신규, Client Component) — 단일 항목만 펼쳐지는 아코디언, `aria-expanded`·`aria-controls` 적용
  - `apps/cnbiz-web/app/page.tsx` — FAQSection을 ServicesOverviewSection과 CTASection 사이에 추가

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/` 렌더링 확인 — FAQ 아코디언 정상 표시(첫 항목 기본 펼침), 다른 질문 클릭 시 이전 항목이 닫히고 클릭한 항목만 펼쳐지는 단일 아코디언 동작 확인, 콘솔 에러 없음

---

## 2026-07-04 (7)

### 추가 (Added)

- **CNBIZ Website v2 — About 페이지 Process(일하는 방식) 섹션 추가**: 새 라우트를 만들지 않고 `/about` 페이지에 섹션을 추가하는 방향으로 사용자 확인 후 진행. 구체적인 방법론·수치는 검증되지 않았으므로, "깊은 이해 → 함께 설계 → 신뢰할 수 있는 실행 → 지속적인 동반자"라는 일반적이고 전문적인 4단계 협업 방식 설명으로 구성(기존 Services 페이지의 영업 프로세스 5단계와는 별개, 회사 고유 수치·사실 없이 범용 표현만 사용)
  - `apps/cnbiz-web/components/sections/AboutProcessSection.tsx`(신규)
  - `apps/cnbiz-web/app/about/page.tsx` — MissionVisionSection과 CTASection 사이에 추가

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/about` 렌더링 확인 — Process 섹션 정상 표시, 콘솔 에러 없음

---

## 2026-07-04 (6)

### 추가 (Added)

- **CNBIZ Website v2 — Portfolio(포트폴리오) 페이지 구현**: `apps/cnbiz-web`에 Portfolio 페이지 신규 구현. REQUEST.md v2 12번(Portfolio)이 프로젝트명·고객사·카테고리·설명·이미지 전 항목 TODO 상태임을 확인하고, 실제 사례를 지어내는 대신 명시적으로 "TODO" 배지가 붙은 placeholder 카드 3개(REQUEST.md의 3행 구조와 동일)로 구성
  - `apps/cnbiz-web/components/sections/PortfolioHeroSection.tsx`(신규) — Portfolio 페이지 히어로("더 나은 사례로 곧 찾아뵙겠습니다")
  - `apps/cnbiz-web/components/sections/PortfolioPlaceholderSection.tsx`(신규) — Case 01~03 placeholder 카드. 점선 테두리·회색 톤·"TODO" 배지로 실제 콘텐츠 카드와 시각적으로 구분, 디자인 토큰(`packages/design-system`)에 정의된 색상만 사용(임의의 강조색 추가하지 않음)
  - `apps/cnbiz-web/app/portfolio/page.tsx`(신규) — PortfolioHero→PortfolioPlaceholder→CTA(공용 컴포넌트 재사용) 순으로 조합, Metadata 적용

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/portfolio` 렌더링 확인 — Hero·3개 TODO placeholder 카드·CTA 정상 표시, 콘솔 에러는 파비콘 404(로고 미수령으로 인한 기존 예상 상태) 1건만 존재

---

## 2026-07-04 (5)

### 추가 (Added)

- **CNBIZ Website v2 — Services(사업소개) 페이지 구현**: `apps/cnbiz-web`에 REQUEST.md v2 7번(Services)에서 확정한 4개 서비스·주요 제공 범위·5단계 도입 프로세스만으로 구성. 실제 고객 사례·포트폴리오는 REQUEST.md 12번이 여전히 전부 TODO 상태라 이번 범위에 포함하지 않음(사례 지어내지 않음)
  - `apps/cnbiz-web/components/sections/ServicesHeroSection.tsx`(신규) — Services 페이지 히어로
  - `apps/cnbiz-web/components/sections/ServicesDetailSection.tsx`(신규) — 4개 서비스 상세(한줄 설명 + 주요 제공 범위), 각 서비스에 `id`(`consulting`/`ai`/`development`/`cloud`) 부여해 기존 Footer·Home `ServicesOverviewSection`의 앵커 링크가 실제로 이동하도록 연결
  - `apps/cnbiz-web/components/sections/ServiceProcessSection.tsx`(신규) — 도입 프로세스 5단계
  - `apps/cnbiz-web/app/services/page.tsx`(신규) — ServicesHero→ServicesOverview(공용 컴포넌트 재사용)→ServicesDetail→ServiceProcess→CTA(공용 컴포넌트 재사용) 순으로 조합, Metadata 적용

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/services`·`/services#cloud` 렌더링 확인 — 4개 서비스 카드→상세 앵커 이동 정상 동작, 도입 프로세스 5단계 정상 표시, 콘솔 에러 없음

---

## 2026-07-04 (4)

### 추가 (Added)

- **CNBIZ Website v2 — About(회사소개) 페이지 구현**: 도메인 전략 확정(`cnbiz.kr`= 신규 공식 홈페이지, `cnbiz.ai.kr`= 기존 운영 사이트 유지·미변경)에 따라 `apps/cnbiz-web`(cnbiz.kr용)에 About 페이지 신규 구현. 회사 연혁·조직도는 설립연도·직원 수 등 의뢰자 확인 사실 정보가 여전히 TODO 상태라 이번 범위에서 제외(v1처럼 임시 수치를 채워 넣지 않음)
  - `apps/cnbiz-web/components/sections/AboutHeroSection.tsx`(신규) — REQUEST.md v2 4번(회사 개요)의 소개 한 줄·소개 상세 문구를 그대로 사용
  - `apps/cnbiz-web/components/sections/CompanyOverviewSection.tsx`(신규) — 회사명·업종·대표 서비스(검증된 값)만 표기, 설립연도·직원 수는 표기하지 않음(TODO 유지)
  - `apps/cnbiz-web/components/sections/MissionVisionSection.tsx`(신규, `id="values"`) — Mission·Vision·핵심가치 4종. Footer의 `/about#values` 링크와 일치
  - `apps/cnbiz-web/app/about/page.tsx`(신규) — AboutHero→CompanyOverview→MissionVision→CTA(공용 컴포넌트 재사용) 순으로 조합, Metadata 적용

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 `/about` 렌더링 확인 — 회사명·업종·대표 서비스·Mission·Vision·핵심가치 정상 표시, 설립연도·직원 수·연혁·조직도 등 미확인 정보는 노출되지 않음을 확인. 콘솔 에러는 파비콘 404(로고 미수령으로 인한 기존 예상 상태) 1건만 존재

---

## 2026-07-04 (3)

### 추가 (Added)

- **CNBIZ Website v2 — 콘텐츠 기반 문서 및 Header·Footer·Home 구현**
  - `apps/cnbiz-web/REQUEST.md`(신규) — v2 전용 의뢰서. 카피라이팅 성격 콘텐츠(헤드라인·Mission·Vision·핵심가치·서비스 설명·프로세스)는 v1 초안을 v2 확정 콘텐츠로 채택하고, 의뢰자만 확인 가능한 사실 정보(설립연도·직원 수·실주소·로고·최종 브랜드 컬러·후기·FAQ 일부)만 TODO로 남김. v1 컴포넌트에 있던 "설립연도 2010"·"직원 150+"·"15년 이상" 등의 수치는 v1 `REQUEST.md`가 실제로는 "추후 기입" 상태였음을 확인하고 사실로 취급하지 않음(TODO 유지)
  - `apps/cnbiz-web/components/layout/{Header,Footer,MobileMenu}.tsx`(신규) — v1 코드 재사용 없이 신규 작성, `packages/ui`(`LinkButton`)·`packages/layout-primitives`(`Container`·`MobileDrawer`) 기반. Footer는 실제 확인되지 않은 주소·SNS 링크를 지어내지 않고 "확인 후 게시 예정"으로 안내
  - `apps/cnbiz-web/components/sections/{Hero,Values,ServicesOverview,CTA}Section.tsx`(신규) — REQUEST.md v2에서 확정한 카피로 Home 페이지 구성. Hero의 신뢰 지표(설립연도·프로젝트 수 등)는 실제 수치 미확정 상태라 UI에 포함하지 않음
  - `apps/cnbiz-web/app/layout.tsx`·`app/page.tsx` — Header/Footer 연결, Hero→Values→ServicesOverview→CTA 순서로 Home 조합

### 검증 (Verified)

- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과
- Playwright로 데스크탑·모바일(390px) 뷰포트에서 Home 페이지 렌더링 확인, 모바일 햄버거 메뉴 열기/닫기 및 nav 링크 동작 확인. 콘솔 에러는 파비콘 404(로고 미수령으로 인한 예상된 상태) 1건만 존재

---

## 2026-07-04 (2)

### 추가 (Added)

- **모노레포 전환 — CNBIZ Website v2 착수**: npm workspaces(`workspaces: ["apps/*", "packages/*"]`)를 도입해 Development OS(기존 루트 `app/`·`lib/`·`components/`, 변경 없음)와 신규 CNBIZ 홈페이지 v2(`apps/cnbiz-web`)를 같은 저장소 안에서 완전히 분리된 프로젝트로 운영. v1의 UI 원자 컴포넌트(Button·Card 등)는 WBS 2.3/2.5 기준 실제로는 각 섹션에 인라인으로만 존재해 추출된 적이 없었음을 확인하고, `DESIGN_SYSTEM.md`/`CNBIZ_RULES.md` 스펙을 기준으로 신규 작성
  - `packages/design-system` — 색상·타이포·레이아웃·radius 토큰(`tokens.ts`)과 Tailwind 4 `@theme` 블록(`theme.css`)
  - `packages/ui` — `Button`·`LinkButton`·`Input`·`Textarea`·`Card` 신규 작성(기존 v1 코드 재사용 아님)
  - `packages/layout-primitives` — `Container`·`Section`·`MobileDrawer`(범용 동작만 추출, v1 Header/Footer의 CNBIZ 전용 콘텐츠는 가져오지 않음)
  - `packages/utils` — `cn()` 클래스 병합 유틸
  - `apps/cnbiz-web` — Next.js 16 신규 앱(자체 `package.json`·`next.config.ts`·`tsconfig.json`·`eslint.config.mjs`), 공유 패키지를 `transpilePackages`로 연결. 임시 플레이스홀더 홈(`app/page.tsx`)만 존재하며 실제 비즈니스 페이지(회사소개·사업소개·포트폴리오·문의)는 아직 미구현
  - 루트 `tsconfig.json`에 `apps`·`packages` 제외 추가, 루트 `eslint.config.mjs`에 `apps/**`·`packages/**` 무시 추가 — 두 프로젝트의 타입체크·린트 범위가 서로 섞이지 않도록 분리(Dev OS의 린트/빌드 범위는 기존과 동일하게 유지)
  - `.gitignore`의 `node_modules`·`.next`·`out` 패턴을 모든 하위 워크스페이스에 적용되도록 일반화

### 검증 (Verified)

- 루트(Development OS) `npm run lint`·`npm run build` 통과 — 기존 35개 라우트 전부 회귀 없음 확인
- `apps/cnbiz-web` `npm run lint`·`npm run build` 통과, 생성된 CSS에서 `packages/design-system`의 `--primary` 토큰(`#005bac`)이 정상적으로 반영됨을 확인(패키지 간 CSS `@import` 해석 검증)

---

## 2026-07-04

### 추가 (Added)

- New Project 부트스트랩 워크플로 — `/projects`에서 "새 Workspace 자동 생성" 모드로 Project를 생성하면 Workspace 생성 → Git 초기화 → 폴더/README/package.json 생성 → `npm install` → 최초 커밋까지 7단계를 하나의 Workflow Run으로 자동 실행. 기존 Workflow Engine(`lib/workflows/engine.ts`)에 3개 Step Kind(`generate-structure`·`generate-readme`·`generate-package-json`, 모두 로컬 fs 연산으로 새 프로세스 없이 처리)와 `retryStep()`(실패한 Step만 재실행), Workspace id/name을 다음 Step으로 전달하는 Context 전파를 추가해 구현. 새 대시보드 없이 기존 Project Manager UI에 진행 상황 패널(Step별 상태·소요시간·에러 메시지, 진행률 바)만 추가
  - `app/api/projects/bootstrap/route.ts`(신규) — Bootstrap Workflow 정의·Run 생성, `app/api/workflows/runs/[id]/retry/route.ts`(신규) — 실패 Step 재시도 API
  - `app/projects/page.tsx` — Run을 1초 간격으로 폴링해 진행 상황 표시, 완료 시 `POST /api/projects`로 Project 자동 등록, 실패 시 재시도·취소 버튼 노출
- Logs Manager 실데이터 연동 — `app/api/logs/route.ts`(신규)에서 기존 Event Bus(`lib/events/eventBus.ts`)의 실행 이력(Terminal·Git 명령, Workflow Run/Step, Agent Task 이벤트)을 조회해 Logs Manager가 표시하는 형식으로 변환. Logs Manager(`app/developer/logs/page.tsx`)가 10건의 고정 Mock 데이터 대신 이 API를 호출하도록 변경(검색·필터·Export UI는 그대로 유지, Refresh 버튼이 실제 재조회를 수행하도록 연결)

### 변경 (Changed)

- 없음

### 수정 (Fixed)

- Terminal(`app/developer/terminal/page.tsx`) — 페이지 진입 직후(클라이언트 하이드레이션 완료 전) Run 버튼을 클릭하면 클릭이 씹히거나 입력한 명령이 조용히 사라져 아무 반응이 없던 문제 수정. `isMounted` 상태를 추가해 하이드레이션이 끝나기 전까지 Run 버튼·명령 입력창을 실제로 비활성화하도록 변경(반복 재현 테스트로 수정 전 첫 클릭 실패율 약 2/3 확인, 수정 후 5/5 연속 성공 확인)
- Project 진행 상황 패널의 "취소" 버튼(`app/projects/page.tsx`) — 이미 종료된(Failed·Completed·Cancelled) Run에 취소 API를 호출해 항상 400 오류가 발생하던 문제 수정. 오류 발생 여부와 무관하게 화면에서 Run을 지워버리는 로직이라 실제로 아직 실행 중인 Run의 취소 요청이 실패해도 진행 상황 패널이 사라지는(추적 불가능해지는) 위험이 있었음. 종료된 Run은 API 호출 없이 즉시 패널을 닫고, 진행 중인 Run은 취소 API가 성공했을 때만 패널을 닫도록 수정, 버튼 라벨도 종료 상태에서는 "닫기"로 표시

### 검증 (Verified)

- New Project 부트스트랩 워크플로 End-to-End 확인 — Playwright로 Project 생성(새 Workspace 자동 생성) → 7단계 Run 완료 → Project 자동 등록 → Open Project → Open Terminal → 실제 명령 실행(`dir`) → Logs Manager에서 실시간 반영까지 전 구간 확인
- 실패 처리 확인 — Workspace 생성 실패(잘못된 경로 문자로 실제 `ENOENT` 유발), Git 초기화 실패(존재하지 않는 cwd), Terminal 명령 실행 실패(존재하지 않는 명령) 각각 실제로 실패시켜 Run 상태·에러 메시지가 정상 표시됨을 확인
- 재시도·취소 확인 — 실패한 Step만 재시도되어 동일하게 재실패함을 확인(전체 Run이 처음부터 재실행되지 않음), 실행 중인 Step에 대한 취소가 약 2초 내 실제 프로세스 종료로 이어짐을 확인(제한 시간 60초 명령이 끝까지 실행되지 않고 즉시 Cancelled 처리됨)
- `npm run lint`·`npm run build` 통과 확인

---

## 2026-07-03

### 추가 (Added)

- Phase 4: AI Workflow Engine — `lib/workflows/`에 Development OS·Agent Engine·Project Manager를 연결하는 워크플로 오케스트레이션 엔진 신규 구현. 새 대시보드는 만들지 않고 서비스 레이어 + API 라우트로만 구성
  - **재사용 중심 설계**: 6종 Step(Create Workspace·Run Terminal·Initialize Git·Execute AI Prompt·Commit Changes·Push Repository) 전부가 새 실행 로직 없이 기존 서비스로만 위임됨 — Create Workspace는 `lib/workspaces/registry.ts`의 `createWorkspace()`, 나머지 5종은 전부 `lib/agents/taskQueue.ts`의 `taskQueue.enqueue()`(→ Agent Service → `executeShellCommand`)로 위임. Git 관련 Step은 `git ` 접두사 자동 분류로 Git 이벤트도 별도 코드 없이 발생
  - `lib/workflows/types.ts`·`lib/workflows/registry.ts`(Workflow 정의 fs 저장 `lib/data/workflows.json`, 기존 registry 패턴과 동일) — Create workflow
  - `lib/workflows/engine.ts` — Execute·Pause·Resume·Cancel(Task Queue의 Pending/Running/Completed/Failed 상태 전이 재사용), 각 Step의 Timestamp·Duration·Logs·Result를 `StepExecutionRecord`로 기록(Execution History). Task 완료 대기는 폴링이 아닌 기존 Event Bus 구독(`eventBus.subscribe`)으로 구현. Cancel은 진행 중인 Step의 `taskQueue.cancel()`을 그대로 호출해 실제 프로세스를 종료
  - `lib/events/eventBus.ts` — `EventCategory`에 `workflow` 한 종류만 추가(기존 agent/terminal/git 카테고리와 이벤트 버스 자체는 그대로 재사용, 새 이벤트 버스를 만들지 않음)
  - API 라우트(신규 페이지 없음) — `app/api/workflows`(목록·생성)·`app/api/workflows/[id]`·`app/api/workflows/[id]/run`, `app/api/workflows/runs`(전체 실행 이력)·`app/api/workflows/runs/[id]`·`.../pause`·`.../resume`·`.../cancel`
  - curl로 End-to-End 검증: Workspace 생성→파일 작성→`git init`→커밋까지 4단계 전부 실제 파일시스템·Git에 반영됨을 확인. Pause(진행 중이던 Step은 끝까지 완료 후 다음 Step 전에 정지)→Resume(나머지 Step 정상 완료) 확인. Cancel 시 10초 대기 명령이 약 1.8초 만에 실제 프로세스 종료됨을 확인(soft-cancel 아님)
  - `npm run lint`·`npm run build` 통과(31개 라우트), Development OS·Project Manager·Agent Engine 전부 회귀 없음을 재확인

- Phase 3: Project Manager — `app/projects/`에 Development OS 위에서 실행되는 첫 번째 애플리케이션 신규 구현
  - `lib/projects/registry.ts` — `ProjectRecord`(Name·Company·Type·Description·Workspace 연결·Status·CreatedAt·LastOpenedAt) fs 기반 저장(`lib/data/projects.json`, Workspace registry와 동일한 패턴)
  - `lib/projects/status.ts` — 기존 공용 서비스 `runTerminalCommand`(`lib/terminal/client.ts`)만 재사용해 Git 상태(branch·dirty count·last commit)와 AI 도구 설치 여부(`claude --version`·`cursor --version`)를 조회. Terminal/GitHub/AI Manager 페이지는 전혀 수정하지 않음
  - `app/api/projects/route.ts`(GET 목록·POST 생성), `app/api/projects/[id]/route.ts`(GET 단건·PATCH로 Last Opened 갱신) 신규 구현. 기존에 있던(구) `app/api/projects/create|list|open`은 VS Code를 직접 실행하는 별개의 구식 개념이라 신규 API로 교체
  - `app/projects/page.tsx` — Project List(Name·Company·Status·Created At·Last Opened) + New Project 폼(Name·Company·Type·Description·**기존** Workspace 선택, 새 Workspace를 만들지 않고 `/api/workspaces`로 기존 목록만 재사용)
  - `app/projects/[id]/page.tsx` — Open Project 시 `useWorkspaceStore().selectWorkspace()`로 Workspace 선택 + Dashboard(Terminal 상태·Git 상태·AI 상태·Recent Activity)를 표시하고 Terminal/GitHub Manager/AI Manager로 이동하는 링크 제공. Development OS의 UI는 재사용만 하고 재구현하지 않음(`components/developer/Card`·`Badge`·`PageHeader`·`StatusMessage` 재사용)
  - `npm run lint`, `npm run build` 모두 통과, Development OS 6개 페이지는 수정 없이 그대로 유지됨을 확인
- Phase 4: AI Agent Engine — AI-WEB-MASTER의 핵심 엔진을 `lib/agents/`·`lib/prompts/`·`lib/events/`에 신규 구현. 새 대시보드/페이지는 만들지 않고, 순수 서비스 레이어 + 이를 노출하는 API 라우트로만 구성
  - **공통 리팩터링(중복 제거 목적)**: Terminal API(`app/api/terminal/route.ts`)에 인라인으로 있던 shell 실행 로직(PowerShell/CMD/Git Bash 실행, `cd` 처리)을 `lib/terminal/server.ts`의 `executeShellCommand()`로 추출. 라우트는 이 함수를 호출하는 얇은 어댑터로 변경(외부 동작·응답 형식은 동일하게 유지, Terminal/GitHub/AI Manager/Project Manager 전 페이지에서 회귀 없음을 재확인). 이 함수를 Agent Engine이 HTTP 왕복 없이 그대로 재사용
  - **Agent Service** — `lib/agents/types.ts`(Agent 인터페이스), `lib/agents/registry.ts`(Agent 등록·조회), `lib/agents/implementations/`(Shell·Claude Code·Cursor 3개 Agent, 모두 `executeShellCommand` 재사용). Claude Code는 `claude -p`로 headless 프롬프트 실행, Cursor는 `cursor --version` 가용성 확인 + Workspace 폴더 열기
  - **Task Queue** — `lib/agents/taskQueue.ts`. Queue·Progress(0~100)·Status(Queued/Running/Success/Failed/Cancelled)·Cancel을 인메모리로 구현. Cancel은 `AbortController`로 실제 프로세스를 종료(soft-cancel이 아닌 실제 kill을 확인)
  - **Prompt Manager** — `lib/prompts/registry.ts`(fs 기반 저장 `lib/data/prompts.json`, Workspace/Project registry와 동일 패턴)로 프롬프트 저장·버전 관리(수정 시 새 버전 추가, 기존 버전 보존), `lib/prompts/executor.ts`로 특정 버전을 Task Queue/Session에 실행 위임
  - **AI Session** — `lib/agents/session.ts`. Workspace에 바인딩된 세션 생성, 세션 내 실행 히스토리(Task 참조) 추적
  - **Event Bus** — `lib/events/eventBus.ts`. Agent(`task.queued`·`task.started`·`task.completed`·`task.failed`·`task.cancelled`)·Terminal·Git(명령어가 `git `으로 시작하면 자동 분류) 이벤트를 `executeShellCommand`/Task Queue에서 발행
  - **API 라우트(신규 페이지 없음)** — `app/api/agents`(목록)·`app/api/agents/run`·`app/api/agents/tasks`·`app/api/agents/tasks/[id]`·`app/api/agents/tasks/[id]/cancel`, `app/api/prompts`·`app/api/prompts/[id]`·`app/api/prompts/[id]/execute`, `app/api/sessions`·`app/api/sessions/[id]`·`app/api/sessions/[id]/run`
  - curl로 전체 파이프라인(Agent 목록 조회 → Task 실행/취소/큐잉 취소 → Prompt 생성/버전 추가/실행 → Session 생성/실행/히스토리 조회) End-to-End 동작 확인, `npm run lint`·`npm run build` 통과, Development OS 6개 페이지와 Project Manager 전부 회귀 없음을 재확인

- AI Manager MVP (Task 010) — `app/developer/ai/page.tsx` 신규 구현. Claude Code(Status·Version·Start·Stop·Restart), ChatGPT(Status·Open·Settings 토글 패널), Cursor(Status·Open·Version), Ollama(Status·Installed Models, 향후 사용) 카드와 AI 실행 로그 영역 추가. 실제 프로세스 실행 없이 로컬 state로만 상태·로그 관리(UI/상태 관리 MVP 단계). 모바일(390px) 반응형 확인 완료
- Logs Manager MVP (Task 011) — `app/developer/logs/page.tsx` 신규 구현. Terminal·Git·AI·System 4개 카테고리의 Mock 로그(Timestamp·Category·Message·Status)를 카드로 표시. Search Logs(메시지 검색)와 All/Terminal/Git/AI/System 필터를 조합 적용, Refresh(Mock 데이터 재조회)·Clear Logs(초기화)·Export(현재 로그를 JSON 파일로 다운로드) 버튼 구현. 모바일(390px) 반응형 확인 완료
- Settings Manager MVP (Task 012) — `app/developer/settings/page.tsx` 신규 구현. General(Theme·Language·Auto Save), Terminal(Default Shell·Font Size·Working Directory), Git(User Name·User Email·Default Branch), AI(Claude Code Path·Cursor Path·ChatGPT URL), Workspace(Default Workspace Path·Auto Open Last Workspace), About(App/Node/Next.js Version) 6개 섹션 구현. Save·Reset(기본값)·Export Settings(JSON 다운로드)·Import Settings(JSON 업로드) 버튼 구현, `localStorage`(`ai-web-master:settings`)로 저장(Database 미사용). 모바일(390px) 반응형 확인 완료
- Phase 2: Integrate Development OS — `lib/settings/store.ts` 신규 구현(`Settings` 타입·`DEFAULT_SETTINGS`·`readSettings()`를 공용 모듈로 분리, Settings Manager가 이를 사용하도록 리팩터링). Settings > Git의 User Name/Email을 Save·Import 시 실제 `git config --global user.name`/`user.email`로 동기화. Terminal API(`app/api/terminal/route.ts`)에 `shell`(PowerShell/CMD/Git Bash) 파라미터를 추가해 요청받은 셸(`powershell.exe`/`cmd.exe`/`bash.exe`)로 실제 실행. Terminal 페이지가 Settings의 Default Shell·Font Size(입력창·출력 영역에 즉시 반영)·Default Workspace Path(Workspace 미선택 시 시작 경로로 자동 적용)를 실제로 사용하도록 연결. AI Manager가 `claude --version`·`cursor --version`을 실행해 실제 설치 여부와 버전을 표시(미설치 시 Start/Open 버튼 비활성화). GitHub Manager의 Commit이 Settings의 Git User Name/Email을 `git -c user.name=... -c user.email=...` 오버라이드로 사용
- Phase 2: Development OS Stabilization — Terminal·Workspace·GitHub·AI·Logs·Settings 6개 페이지를 전수 검토하고 공용 컴포넌트/훅으로 정리
  - `components/developer/PageHeader.tsx`, `Card.tsx`, `Badge.tsx`, `StatusMessage.tsx`(+`LoadingText`), `DeveloperNav.tsx` 신규 구현 — 6개 페이지에서 중복되던 헤더·카드·배지·로딩/에러 메시지 UI를 공용 컴포넌트로 추출
  - `lib/terminal/client.ts`(`runTerminalCommand`·`fetchDefaultCwd`) 신규 구현 — Terminal/GitHub/AI/Settings 4곳에 흩어져 있던 `/api/terminal` fetch 보일러플레이트를 공용 함수로 통합
  - `lib/hooks/useResolvedCwd.ts` 신규 구현 — Terminal·GitHub에 중복돼 있던 cwd 해석 로직(Workspace → Settings Default Workspace Path → 서버 기본값)을 공용 훅으로 추출. 이 과정에서 GitHub Manager에 없던 "Default Workspace Path" fallback을 Terminal과 동일하게 적용해 두 페이지의 동작을 일치시킴(기존 불일치 수정)
  - `app/developer/layout.tsx` 신규 구현 — 6개 페이지가 각자 선언하던 `<main className="min-h-screen bg-gray-950 ...">` 래퍼를 공용 레이아웃으로 통합하고, 모든 도구를 오가는 `DeveloperNav`를 추가(라우팅 개선). `app/developer/page.tsx`는 nav와 중복되던 3개 링크 목록을 제거하고 안내 문구만 남기도록 단순화
  - Workspace 목록 로딩 시 fetch 실패에 대한 에러 처리 추가(기존에는 실패 시 무한 로딩 상태로 남을 수 있었음), Terminal/GitHub의 cwd 해석 실패도 "Loading..." 대신 에러 메시지로 표시
  - Settings의 저장/가져오기 상태 메시지가 Git 설정 동기화 실패 시에도 항상 초록색으로 표시되던 버그 수정(`StatusMessage` 도입으로 성공/실패에 따라 초록/빨강 구분)
  - `eslint.config.mjs`에 `*.cjs` 무시 패턴 추가 — Next.js 앱 소스가 아닌 독립 스크립트(`screenshot.cjs`)의 `require()` 오탐 제거
  - `npm run lint`, `npm run build` 모두 경고 없이 통과 확인
- Terminal Engine (Task 002) — `app/api/terminal/route.ts` 신규 구현. POST로 받은 `command`를 `child_process.spawn`으로 Windows PowerShell에 전달하여 실행하고 결과를 `{ success, output }` / `{ success: false, error }` JSON으로 반환
- `app/developer/terminal/page.tsx`를 Client Component로 전환하여 실제 API와 연결 — `useState`(command/output/isLoading), Run 버튼·Enter 키 실행, 출력 누적, Clear 버튼, 로딩 상태 표시 추가. 기존 UI(Tailwind 스타일·레이아웃)는 그대로 유지
- `pwd`·`dir`·`git status`·`node -v`·`npm -v` 명령으로 API·UI 동작 확인 완료
- Terminal Test & Fix (Task 003) — 출력을 `{ type, text }` 라인 배열로 구조화하여 명령(`> command`)은 흰색, 정상 출력은 초록색, 에러는 빨간색(`text-red-500`)으로 구분 렌더링. `pwd`·`dir`·`node -v`·`npm -v`·`git --version` 명령으로 재검증 완료
- Workspace Manager (Task 003) — `lib/mock/workspaces.ts`(Workspace 타입·Mock 데이터), `app/developer/workspace/page.tsx`(Workspace 목록: Search·New Workspace·Rename·Delete·Open, 카드에 Name·Path·Status·Last Opened 표시), `app/developer/workspace/[id]/page.tsx`(Workspace 상세: Files·Terminal·GitHub·AI·Logs 탭, Mock 콘텐츠) 신규 구현. DB 미사용, Mock Data 기반. 모바일(390px) 반응형 확인 완료
- Terminal Session (Task 004) — `app/api/terminal/route.ts`에 `GET`(초기 cwd 반환) 추가, `POST`가 클라이언트가 보낸 `cwd`를 기준으로 PowerShell을 실행하고 실행 후 `cwd`를 응답에 포함하도록 개선. `cd` 명령은 PowerShell로 넘기지 않고 서버에서 직접 경로를 검증·해석(`path.resolve`, `~`·`..`·상대/절대 경로 지원)하여 존재하지 않는 경로는 에러 처리
- `app/developer/terminal/page.tsx` — 현재 작업 경로를 상단과 입력창 Prompt(`{cwd} >`)에 표시, 명령 실행마다 서버가 반환한 `cwd`로 갱신하여 다음 명령에도 유지. `↑`/`↓` 방향키로 명령 히스토리 탐색 기능 추가. 출력 영역에 자동 스크롤(`useRef` + `useEffect`) 추가
- `pwd`·`cd app`·`dir`·`cd ..`·`git status`·`npm -v` 순차 실행 및 히스토리 탐색으로 재검증 완료
- Workspace Session (Task 005) — `lib/store/workspace-store.tsx`에 `WorkspaceStoreProvider`/`useWorkspaceStore` 신규 구현. 현재 Workspace(`id`·`name`·`path`)를 React Context로 보관하고 `localStorage`(`ai-web-master:current-workspace`)에 저장해 새로고침 후에도 유지. `app/developer/layout.tsx`를 추가해 `/developer` 하위 전체에 Provider 적용
- Workspace 목록·상세 페이지에서 Workspace를 열면(`Open`/카드 이름 클릭, 상세 페이지 진입) `selectWorkspace`를 호출해 현재 Workspace로 저장하도록 연결
- `app/developer/terminal/page.tsx` — 현재 Workspace가 있으면 Terminal의 초기 작업 경로(cwd)를 `Workspace.path`로 사용(없으면 기존 `process.cwd()` fallback 유지), 헤더에 `Workspace: {name}` 표시 추가. Workspace를 변경한 뒤 Terminal로 이동하면 자동으로 새 경로를 반영
- Real Workspace (Task 006) — `lib/workspaces/registry.ts` 신규 구현. `fs.mkdirSync`로 실제 폴더를 생성하고 `name`·`path`·`createdAt`을 `lib/data/workspaces.json`(machine-local, `.gitignore` 처리)에 기록. 목록 조회 시 `fs.existsSync`로 실제 존재하는 폴더만 표시(삭제된 폴더는 registry에서 자동 정리)
- `app/api/workspaces/route.ts` 신규 구현 — `GET`(실제 폴더 기준 Workspace 목록), `POST`(이름·경로를 받아 실제 폴더 생성 및 등록, 존재하지 않는 경로는 `recursive: true`로 자동 생성)
- `app/workspaces/page.tsx` 신규 구현 — Workspace 목록·New Workspace 생성 폼(Name 입력 시 Path를 `D:/Workspace/{name}`로 자동 제안, 직접 수정 가능), Open 클릭 시 `useWorkspaceStore`로 현재 Workspace 저장 후 `/developer/terminal`로 이동
- `app/layout.tsx`에 `WorkspaceStoreProvider`를 루트 레벨로 이동해 `/workspaces`와 `/developer/terminal`이 하나의 Context를 공유하도록 변경
- GitHub Manager (Task 007) — `app/developer/github/page.tsx` 신규 구현. Terminal API(`/api/terminal`)를 재사용해 `git status --porcelain`·`git branch`·`git remote -v`·`git log --oneline -5`를 실행하고 Repository Name·Branch·Remote URL·Last Commit·Git Status(Modified/Added/Deleted/Untracked)·Git Log(최근 5개)를 화면에 표시. Clone·Pull·Push·Fetch 버튼과 Commit Message 입력 후 커밋(`git add -A` + `git commit -m`) 기능 추가, 액션 성공 시 자동 새로고침. GitHub API는 사용하지 않고 로컬 Git 명령만 사용

### 변경 (Changed)

- Mock Workspace 전체 제거 — `lib/mock/workspaces.ts`, `app/developer/workspace/page.tsx`, `app/developer/workspace/[id]/page.tsx`, `app/developer/layout.tsx`(Provider가 루트로 이전되어 불필요) 삭제하고 실제 폴더 기반 구현(`app/workspaces/`)으로 대체
- 라우팅 정리(Task 008) — `app/workspaces/page.tsx`를 `app/developer/workspace/page.tsx`로 이동해 `/developer/workspace`·`/developer/terminal`·`/developer/github` 3개 라우트를 `/developer/*` 하위로 통일. 빈 껍데기 상태였던 `app/developer/[id]/page.tsx`(라우팅 충돌로 `/developer/workspace` 500 에러의 원인이었음)와 `app/developer/ai`·`create`·`logs`·`projects`·`settings` 아래의 빈 스텁 페이지를 제거해 `npm run build` type-check 실패 원인 제거. `app/developer/page.tsx`가 존재하지 않는 `@/components/developer/DeveloperCenter`를 import하던 문제를 Workspace·Terminal·GitHub로 이동하는 최소한의 링크 목록으로 교체

### 수정 (Fixed)

- `app/api/terminal/route.ts` — PowerShell 실행 결과에 한글이 포함된 경우(`dir`의 "디렉터리" 헤더, PowerShell 오류 메시지 등) 콘솔 코드페이지 불일치로 문자가 깨지던 문제 수정. 실행 명령 앞에 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;`을 추가해 UTF-8로 통일
- `npm run build` 프로덕션 빌드 실패 수정 — 위 라우팅 정리로 `next build`가 오류 없이 완료되고 `/developer`·`/developer/workspace`·`/developer/terminal`·`/developer/github`가 모두 정적/동적 라우트로 정상 생성됨을 확인

---

## 2026-07-01

### 추가 (Added)

- 회사소개 페이지(`/about`) 신규 구현 — `AboutHeroSection`, `VisionMissionSection`(id="values"), `HistorySection`(id="history"), `TeamSection`
- 연혁·조직 콘텐츠는 자료 수령 전까지 임시 데이터로 구성 (WBS 5.3·5.4)
- 헤더 메인 메뉴에 "포트폴리오" 추가, `/portfolio` Placeholder 페이지 신규 구현 (`PortfolioComingSoonSection`) — 상세 콘텐츠는 자료·기획 확정 후 추가 예정 (WBS 7단계 신설)
- 사업소개 페이지(`/services`) 신규 구현 — `ServicesHeroSection`, `ServicesOverviewSection`, `ServicesDetailSection`(id="consulting"·"ai"·"development"·"cloud"), `ServiceProcessSection`(도입 프로세스 5단계)
- 문의하기 페이지(`/contact`) UI 신규 구현 — `ContactForm`(Client Component, 이름·연락처·이메일·문의내용 4개 필드), `ContactSection`(연락처 정보 카드 + 폼 조합, id="form"). 클라이언트 유효성 검사와 idle/submitting/success/error 제출 피드백 UI 포함. 이메일 발송 API(`app/api/contact/route.ts`)는 사용자 승인 전까지 미구현 — 폼은 `/api/contact` 호출 구조만 미리 연결해두어, 현재는 항상 오류 상태 UI로 정상 처리됨
- SEO 구현 — `lib/site-config.ts`(공통 SITE_URL·OG 기본값), `app/opengraph-image.tsx`(`next/og` 기반 동적 OG 이미지), `app/sitemap.ts`(확정 5페이지), `app/robots.ts`(`/login`·`/signup`·`/admin` 크롤링 차단), 루트 레이아웃에 Organization JSON-LD 추가. 전 페이지에 canonical·OG(siteName/locale/image)·Twitter Card 적용

- `globals.css`에 DESIGN_SYSTEM.md 기준 컬러 토큰 추가 (`--primary: #005BAC`, `--primary-light`, `--primary-dark`, `--secondary: #1F2937`)

### 변경 (Changed)

- 메인페이지 Hero 섹션 색상을 디자인 시스템 토큰으로 교체, 버튼 radius 8px로 통일, 섹션 패딩을 80px 기준으로 조정, 버튼 키보드 포커스 스타일 추가
- Header·MobileMenu의 강조 색상(`blue-600`)을 Primary 토큰으로 교체, 모바일 메뉴 CTA 버튼 radius를 Header와 동일한 8px로 통일
- Hero 배지 라벨 크기를 `text-xs`→`text-sm`으로 수정하여 CNBIZ_RULES.md Label 규격 및 사이트 내 다른 섹션 라벨과 통일, 섹션 패딩을 `py-20 lg:py-24`로 재조정(모바일 80px·데스크탑 96px)

### 수정 (Fixed)

- 없음

---

## 2026-06-30

### 추가 (Added)

- Claude Code 프로젝트 문서 구성
- CLAUDE.md 작성
- AGENTS.md 작성
- PROJECT_VISION.md 작성
- PROJECT_ROADMAP.md 작성
- ARCHITECTURE.md 작성
- TECH_STACK.md 작성
- CNBIZ_RULES.md 작성
- WBS.md 작성

### 변경 (Changed)

- AI 작업 규칙 추가
- 작업 시작/종료 절차 추가

### 수정 (Fixed)

- 없음
