import { createHash, randomBytes } from "node:crypto";
import { buildConfig, DEFAULT_COMPANY, DEFAULT_MIN_WAGE, effectiveMinWage, fmtPhone, insOff, isValidSignature, parseInsForm, validateInsForm, validateWorkerInfo } from "..";
import type { ContractConfig } from "..";
import type { ConfigRecord, ContractStore, SettingsRecord, SubmissionRecord } from "./store";

export const newToken = (): string => randomBytes(12).toString("base64url");
export const newId = (): string => randomBytes(9).toString("base64url");

export const defaultSettings = (): SettingsRecord => ({ company: { ...DEFAULT_COMPANY }, minWage: DEFAULT_MIN_WAGE, updatedAt: "" });

const todayKst = (): string => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * 공통 설정을 불러온다. 최저시급은 `date`(기본 오늘, 한국 시간)에 적용되는 값으로 돌려준다 — 급여는 그 달 1일 날짜를 넘긴다.
 * 저장된 값이 법정 최저시급이면 날짜에 맞는 법정 값으로 바뀌고, 사업주가 직접 정한 값은 그대로다.
 */
export async function loadSettings(store: ContractStore, date: string = todayKst()): Promise<SettingsRecord> {
  const s = (await store.getSettings()) ?? defaultSettings();
  return { ...s, minWage: effectiveMinWage(s.minWage, date) };
}

/** 저장된 직원 설정 + 현재 공통 설정을 합친 렌더링용 전체 설정. */
export function effectiveConfig(settings: SettingsRecord, rec: ConfigRecord): ContractConfig {
  return buildConfig(settings.company, rec.config);
}

/**
 * 근로자가 화면에서 본 계약 내용의 버전. 계약서에 들어가는 내용(조건·회사 정보)이 바뀌면 값이 달라진다.
 * 관리자 메모(label)와 사업주 서명(ownerSig)은 근로자가 읽는 계약 조건이 아니므로 제외한다.
 */
export function contractVersion(config: ContractConfig): string {
  return createHash("sha256").update(JSON.stringify({ ...config, label: "", ownerSig: "" })).digest("hex").slice(0, 16);
}

export type ServiceResult = { status: number; body: Record<string, unknown> };

const SIG_MIN_LENGTH = 150;

/**
 * 근로자 서명 제출. 계약 조건은 클라이언트가 보낸 값을 쓰지 않고, 서버가 저장된 설정으로
 * 서명 시점 스냅샷을 만든다. 서명 시각도 서버 시각이다. 한 토큰으로는 1건만 제출할 수 있다.
 */
export async function submitContract(store: ContractStore, token: string, body: unknown, now: Date = new Date()): Promise<ServiceResult> {
  const rec = await store.getConfig(token);
  if (!rec) return { status: 404, body: { ok: false, error: "계약서 링크를 확인해 주세요." } };
  if (await store.getSubmissionByToken(token)) return { status: 409, body: { ok: false, error: "이미 제출된 계약서입니다." } };
  if (typeof body !== "object" || body === null) return { status: 400, body: { ok: false, error: "요청 형식이 올바르지 않습니다." } };
  const b = body as Record<string, unknown>;

  // 근로자가 읽은 뒤 사업주가 계약 내용을 고쳤다면, 읽지 않은 내용에 서명하지 않도록 제출을 막고 다시 읽게 한다.
  const settings = await loadSettings(store);
  const snapshot: ContractConfig = { ...effectiveConfig(settings, rec), label: "" };
  if (typeof b.version !== "string" || b.version !== contractVersion(snapshot)) {
    return { status: 412, body: { ok: false, code: "changed", error: "사업주가 계약 내용을 수정했습니다. 바뀐 내용을 다시 확인한 뒤 서명해 주세요." } };
  }

  const info = { name: String(b.name ?? ""), phone: String(b.phone ?? ""), address: String(b.address ?? "") };
  const v = validateWorkerInfo(info);
  if (!v.ok) return { status: 400, body: { ok: false, error: "입력 내용을 확인해 주세요.", fields: v.errors } };
  if (!isValidSignature(b.sig) || (b.sig as string).length < SIG_MIN_LENGTH) {
    return { status: 400, body: { ok: false, error: "서명 이미지가 올바르지 않습니다. 다시 서명해 주세요." } };
  }

  let insForm = null;
  if (insOff(snapshot).length) {
    insForm = parseInsForm(b.insForm);
    const msg = validateInsForm(snapshot, insForm);
    if (msg) return { status: 400, body: { ok: false, error: msg } };
  }

  const record: SubmissionRecord = {
    id: newId(),
    configToken: token,
    configSnapshot: snapshot,
    name: info.name.trim(),
    phone: fmtPhone(info.phone),
    address: info.address.trim(),
    sig: b.sig as string,
    signedAt: now.toISOString(),
    insForm,
    ownerSig: null,
    countersignedAt: null,
    editedAt: null,
  };
  if (!(await store.insertSubmission(record))) return { status: 409, body: { ok: false, error: "이미 제출된 계약서입니다." } };
  return { status: 201, body: { ok: true, signedAt: record.signedAt, snapshot } };
}
