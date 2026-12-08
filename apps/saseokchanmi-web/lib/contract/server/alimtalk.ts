import { SITE_URL } from "@/lib/site-config";
import { postSolapiMessages, type Env, type NotifyResult } from "./notify";

/**
 * 카카오 알림톡(SOLAPI). 알림톡은 SOLAPI에 승인된 템플릿의 문구 그대로만 보낼 수 있어서,
 * 아래 `body`가 곧 템플릿 등록 문구다(`#{변수}` 자리만 보낼 때 바뀐다). 문구를 바꾸면 SOLAPI 템플릿도 같이 다시 승인받아야 한다.
 * - 변수 값에는 이름·월·일자 같은 최소한만 넣는다. 금액·주소·전화번호는 넣지 않는다.
 * - 환경변수가 없으면 보내지 않고 이유를 돌려준다. 실패해도 예외를 던지지 않는다.
 */

export type AlimtalkKind = "contract" | "payslip" | "payslipLink" | "missing" | "absence";

export interface AlimtalkTemplate {
  label: string;
  /** 템플릿 ID를 담는 환경변수 이름 */
  env: string;
  body: string;
  /** 웹링크 버튼 이름(템플릿에 등록한 것과 같아야 한다). 버튼이 없는 템플릿이면 빈 문자열 */
  button: string;
  /**
   * SOLAPI에 등록하는 버튼 링크(사이트 주소 뒤 부분). 카카오는 등록한 주소와 보내는 주소가 맞아야 통과시킨다.
   * `#{변수}`가 들어 있으면 그 변수도 variables로 같이 보낸다(주소는 직원마다 달라지는 부분만 변수로 둔다).
   */
  buttonPath: string;
}

export const ALIMTALK: Record<AlimtalkKind, AlimtalkTemplate> = {
  contract: {
    label: "근로계약서 작성 요청",
    env: "SOLAPI_TPL_CONTRACT",
    body: "[사색찬미한정식]\n#{이름}님, 근로계약서 작성을 요청드립니다.\n\n아래 버튼에서 계약 내용을 확인하고 서명해 주세요.\n문의는 매장으로 연락 부탁드립니다.",
    button: "계약서 작성하기",
    buttonPath: "/contract/#{토큰}",
  },
  payslip: {
    label: "급여명세서 확정 안내",
    env: "SOLAPI_TPL_PAYSLIP",
    body: "[사색찬미한정식]\n#{이름}님, #{귀속월} 급여명세서가 확정되었습니다.\n\n임금 지급일: #{지급일}\n명세서 내용은 매장으로 문의해 주세요.",
    button: "매장 안내 보기",
    buttonPath: "",
  },
  /** 직원이 PIN으로 본인 명세서를 확인하는 링크가 있는 버전. 템플릿이 승인되어 환경변수가 있을 때만 쓰고, 없으면 위 payslip(안내만)으로 보낸다. */
  payslipLink: {
    label: "급여명세서 확정 안내(확인 링크)",
    env: "SOLAPI_TPL_PAYSLIP_LINK",
    body: "[사색찬미한정식]\n#{이름}님, #{귀속월} 급여명세서가 확정되었습니다.\n\n임금 지급일: #{지급일}\n아래 버튼에서 PIN 4자리를 입력해 명세서를 확인해 주세요.",
    button: "급여명세서 확인",
    buttonPath: "/payslip/#{토큰}",
  },
  missing: {
    label: "퇴근 기록 누락 안내(사장님)",
    env: "SOLAPI_TPL_MISSING",
    body: "[사색찬미한정식]\n퇴근 기록이 없는 직원이 #{인원}명 있습니다.\n\n#{직원}\n\n월간 기록부에서 퇴근 시각을 정정해 주세요. 정정 전에는 해당 직원이 출근을 기록할 수 없습니다.",
    button: "출퇴근 관리",
    buttonPath: "/admin/clock",
  },
  absence: {
    label: "출근 기록 확인 요청(직원)",
    env: "SOLAPI_TPL_ABSENCE",
    body: "[사색찬미한정식]\n#{이름}님, #{날짜}에 출근 기록이 없습니다.\n\n출근하셨다면 매장으로 알려 주세요. 휴무나 연차로 합의한 날이면 그대로 두셔도 됩니다.",
    button: "",
    buttonPath: "",
  },
};

/** 카카오가 변수 값에 허용하는 길이(40자)를 넘지 않게 자른다. */
export const clipVar = (s: string, max = 40): string => (s.length > max ? s.slice(0, max - 1) + "…" : s);

/** 템플릿 문구에 변수를 채운 결과(미리보기·시험용). 실제 발송 문구는 SOLAPI가 같은 방식으로 만든다. */
export function renderAlimtalk(kind: AlimtalkKind, vars: Record<string, string>): string {
  return ALIMTALK[kind].body.replace(/#\{([^}]+)\}/g, (_, k: string) => vars[k] ?? "");
}

/** 휴대전화 번호면 숫자만, 아니면 null. */
export function mobileOf(raw: string): string | null {
  const d = String(raw ?? "").replace(/\D/g, "");
  return /^01[016789]\d{7,8}$/.test(d) ? d : null;
}

/** 쉼표·세미콜론·공백으로 여러 번호를 적은 값을 번호 목록으로 나눈다(중복·빈 값은 뺀다). 번호 검증은 sendAlimtalk가 한다. */
export function splitNumbers(raw: string | undefined): string[] {
  const seen = new Set<string>();
  for (const part of String(raw ?? "").split(/[,;\s]+/)) {
    const d = part.replace(/\D/g, "");
    if (d) seen.add(d);
  }
  return [...seen];
}

/** 사장님이 알림톡을 받는 번호들. SOLAPI_KAKAO_TO가 우선이고 없으면 SOLAPI_TO를 쓴다(clock-alert와 같은 규칙). */
export function ownerKakaoNumbers(env: Env = process.env): string[] {
  return splitNumbers(env.SOLAPI_KAKAO_TO?.trim() || env.SOLAPI_TO);
}

/** 번호 가운데를 가려 화면에 보여 줄 때 쓴다. 010-****-5678 */
export function maskPhone(digits: string): string {
  return digits.length >= 8 ? `${digits.slice(0, 3)}-****-${digits.slice(-4)}` : "***";
}

/** 알림톡을 보내려면 필요한데 비어 있는 환경변수 이름들. 비어 있으면 보낼 수 있다. */
export function alimtalkMissing(kind: AlimtalkKind, env: Env = process.env): string[] {
  const need = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_FROM", "SOLAPI_KAKAO_PFID", ALIMTALK[kind].env];
  return need.filter((k) => !env[k]?.trim());
}

export type AlimtalkResult = NotifyResult & { skipped?: boolean };

/** 알림톡 한 건 발송. `link`는 버튼이 여는 주소다. */
export async function sendAlimtalk(
  kind: AlimtalkKind,
  args: { to: string; vars: Record<string, string>; link: string },
  env: Env = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<AlimtalkResult> {
  const missing = alimtalkMissing(kind, env);
  if (missing.length) return { channel: "kakao", ok: false, skipped: true, error: `알림톡 설정이 비어 있습니다: ${missing.join(", ")}` };
  const to = mobileOf(args.to);
  if (!to) return { channel: "kakao", ok: false, error: "휴대전화 번호를 확인해 주세요." };
  const variables = Object.fromEntries(Object.entries(args.vars).map(([k, v]) => [`#{${k}}`, clipVar(v)]));
  const r = await postSolapiMessages(
    env,
    [
      {
        to,
        from: env.SOLAPI_FROM!.replace(/\D/g, ""),
        type: "ATA",
        kakaoOptions: {
          pfId: env.SOLAPI_KAKAO_PFID!.trim(),
          templateId: env[ALIMTALK[kind].env]!.trim(),
          variables,
          // 카카오톡을 쓰지 않는 번호에 문자로 대신 보내지 않는다(요금·내용 노출 방지).
          disableSms: true,
          // 버튼이 없는 템플릿에는 buttons를 보내지 않는다(등록하지 않은 버튼을 붙이면 카카오가 거부한다).
          ...(ALIMTALK[kind].button ? { buttons: [{ buttonType: "WL", buttonName: ALIMTALK[kind].button, linkMo: args.link, linkPc: args.link }] } : {}),
        },
      },
    ],
    fetchFn,
  );
  return { channel: "kakao", ...r };
}

export const contractLink = (token: string) => `${SITE_URL}/contract/${token}`;
