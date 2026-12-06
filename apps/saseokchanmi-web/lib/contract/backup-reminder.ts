/**
 * "마지막 백업이 언제였나" 안내 (순수 함수 + 브라우저 기록).
 * 백업은 관리자가 파일로 내려받는 방식이라 서버는 받았는지 알 수 없다. 그래서 내려받은 시각을 이 브라우저에 기록하고,
 * 다른 기기나 브라우저에서 받은 백업은 반영되지 않는다.
 */

export const BACKUP_KEY = "saseokchanmi-admin-last-backup";
/** 이 기간(일)이 지나면 백업하라고 눈에 띄게 알린다. 월말마다 받는 것을 기준으로 한다. */
export const BACKUP_STALE_DAYS = 30;

export interface BackupReminder {
  tone: "ok" | "warn";
  /** 큰 글씨 */
  value: string;
  detail: string;
}

export function buildBackupReminder(lastIso: string | null, nowMs: number): BackupReminder {
  const t = lastIso ? Date.parse(lastIso) : NaN;
  if (!Number.isFinite(t)) {
    return { tone: "warn", value: "기록 없음", detail: "이 브라우저에서 받은 백업이 없습니다. 월말이나 큰 변경 전에 백업 파일을 받아 두세요." };
  }
  const days = Math.max(0, Math.floor((nowMs - t) / 86_400_000));
  const value = days === 0 ? "오늘" : `${days}일 전`;
  if (days >= BACKUP_STALE_DAYS) return { tone: "warn", value, detail: `마지막 백업 후 ${BACKUP_STALE_DAYS}일이 지났습니다. 새 백업을 받아 두세요.` };
  return { tone: "ok", value, detail: "최근에 백업했습니다. 월말마다 한 번씩 받아 두면 안전합니다." };
}

export function readLastBackup(): string | null {
  try {
    return window.localStorage.getItem(BACKUP_KEY);
  } catch {
    return null; // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 기록 없음으로 본다
  }
}

export function recordBackupNow(): void {
  try {
    window.localStorage.setItem(BACKUP_KEY, new Date().toISOString());
  } catch {
    /* 기록하지 못해도 백업 자체에는 영향이 없다 */
  }
}
