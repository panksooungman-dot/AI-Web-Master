/** 네이버 톡톡 챗봇 API로 무엇이 오는지 확인한 기록. 손님 정보는 가린 모양만 남긴다. */
export interface NaverProbe {
  /** 받은 시각 ISO */
  at: string;
  event: string;
  /** echo일 때 원래 이벤트 */
  echoed: string;
  /** 글에 "예약번호"가 있는지 */
  card: boolean;
  /** 글자를 가린 본문. 예약과 상관없는 이벤트는 비운다. */
  shape: string;
}

export const MAX_PROBES = 20;
