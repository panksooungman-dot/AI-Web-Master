import { normalizeClockGeo } from "../clock-geo";
import type { NaverProbe } from "../naver-probe";
import { normalizeRequest, type ScheduleRequest } from "../requests";
import { normalizeMonthLock } from "../month-lock";
import { compareReservations, normalizeReservation, type Reservation } from "../reservation";
import { normalizeWeek } from "../weekly";
import { depositKey } from "../deposit";
import type { ClockAuditRecord, ClockEventRecord, ClockPinRecord, ConfigRecord, ContractStore, DepositRecord, DepositSettings, LoginAttempt, PayrollSettingsRecord, PayslipRecord, SettingsRecord, SubmissionRecord } from "./store";

/**
 * Postgres(Neon) 저장소. 드라이버에 묶이지 않도록 "SQL 한 줄 실행기"만 받는다
 * (운영: Neon HTTP 드라이버, 테스트: node-postgres). 데이터는 파일/메모리 저장소와 같은 모양이고,
 * 시각은 ISO 문자열 그대로 text로 저장해 변환 오류가 없게 한다.
 * 근로자 제출은 계약 설정(config_token) 하나에 1건만 들어가며, 설정을 지워도 제출 건은 남는다(외래키 없음).
 */

export type Row = Record<string, unknown>;
export type SqlRunner = (text: string, params?: unknown[]) => Promise<Row[]>;

/** 테이블 생성문(여러 번 실행해도 안전). 첫 요청 때 자동으로 만들어 별도 마이그레이션이 필요 없다. */
export const SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS contract_config (
    token text PRIMARY KEY,
    config jsonb NOT NULL,
    created_at text NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS company_settings (
    id integer PRIMARY KEY CHECK (id = 1),
    company jsonb NOT NULL,
    min_wage integer NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS contract_submission (
    id text PRIMARY KEY,
    config_token text NOT NULL UNIQUE,
    config_snapshot jsonb NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    address text NOT NULL,
    sig text NOT NULL,
    signed_at text NOT NULL,
    ins_form jsonb,
    owner_sig text,
    countersigned_at text,
    edited_at text
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempt (
    key text PRIMARY KEY,
    count integer NOT NULL,
    first_at bigint NOT NULL,
    locked_until bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clock_pin (
    submission_id text PRIMARY KEY,
    hash text NOT NULL,
    salt text NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clock_event (
    id text PRIMARY KEY,
    submission_id text NOT NULL,
    kind text NOT NULL,
    at text NOT NULL,
    source text NOT NULL,
    note text NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS clock_event_submission_at ON clock_event (submission_id, at)`,
  `CREATE TABLE IF NOT EXISTS clock_audit (
    id text PRIMARY KEY,
    event_id text NOT NULL,
    submission_id text NOT NULL,
    action text NOT NULL,
    before jsonb,
    after jsonb,
    reason text NOT NULL,
    at text NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS clock_audit_submission_at ON clock_audit (submission_id, at)`,
  `CREATE TABLE IF NOT EXISTS payroll_setting (
    id integer PRIMARY KEY CHECK (id = 1),
    data jsonb NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payslip (
    id text PRIMARY KEY,
    submission_id text NOT NULL,
    month text NOT NULL,
    data jsonb NOT NULL,
    confirmed_at text NOT NULL,
    UNIQUE (submission_id, month)
  )`,
  `CREATE TABLE IF NOT EXISTS deposit (
    id text PRIMARY KEY,
    amount bigint NOT NULL,
    depositor text NOT NULL,
    occurred_at text NOT NULL,
    received_at text NOT NULL,
    confirmed_at text,
    memo text NOT NULL,
    unparsed boolean NOT NULL DEFAULT false,
    dedupe_key text UNIQUE
  )`,
  `ALTER TABLE deposit ADD COLUMN IF NOT EXISTS receipt text`,
  `CREATE INDEX IF NOT EXISTS deposit_occurred_at ON deposit (occurred_at)`,
  `CREATE TABLE IF NOT EXISTS deposit_setting (
    id integer PRIMARY KEY CHECK (id = 1),
    exclude_names jsonb NOT NULL DEFAULT '[]'::jsonb,
    last_ingest_at text
  )`,
  `CREATE TABLE IF NOT EXISTS naver_probe (
    id integer PRIMARY KEY CHECK (id = 1),
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clock_geo_setting (
    id integer PRIMARY KEY CHECK (id = 1),
    data jsonb NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS schedule_request (
    id text PRIMARY KEY,
    submission_id text NOT NULL,
    status text NOT NULL,
    created_at text NOT NULL,
    data jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_schedule (
    week text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS month_lock (
    month text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reservation (
    id text PRIMARY KEY,
    status text NOT NULL,
    date text NOT NULL,
    created_at text NOT NULL,
    data jsonb NOT NULL
  )`,
];

const json = (v: unknown): string => JSON.stringify(v);
/** 드라이버에 따라 jsonb가 문자열로 올 수 있어 방어적으로 푼다. */
const parse = <T>(v: unknown): T => (typeof v === "string" ? (JSON.parse(v) as T) : (v as T));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const toDeposit = (r: Row): DepositRecord => ({
  id: String(r.id),
  amount: Number(r.amount),
  depositor: String(r.depositor),
  occurredAt: String(r.occurred_at),
  receivedAt: String(r.received_at),
  confirmedAt: str(r.confirmed_at),
  memo: String(r.memo),
  ...(r.unparsed === true ? { unparsed: true } : {}),
  ...(r.receipt === "needed" || r.receipt === "done" ? { receipt: r.receipt } : {}),
});

const toConfig = (r: Row): ConfigRecord => ({
  token: String(r.token),
  config: parse(r.config),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});

const toSubmission = (r: Row): SubmissionRecord => ({
  id: String(r.id),
  configToken: String(r.config_token),
  configSnapshot: parse(r.config_snapshot),
  name: String(r.name),
  phone: String(r.phone),
  address: String(r.address),
  sig: String(r.sig),
  signedAt: String(r.signed_at),
  insForm: r.ins_form === null || r.ins_form === undefined ? null : parse(r.ins_form),
  ownerSig: str(r.owner_sig),
  countersignedAt: str(r.countersigned_at),
  editedAt: str(r.edited_at),
});

const toClockPin = (r: Row): ClockPinRecord => ({ submissionId: String(r.submission_id), hash: String(r.hash), salt: String(r.salt), updatedAt: String(r.updated_at) });
const toClockEvent = (r: Row): ClockEventRecord => ({
  id: String(r.id),
  submissionId: String(r.submission_id),
  kind: r.kind === "out" ? "out" : "in",
  at: String(r.at),
  source: r.source === "admin" ? "admin" : "device",
  note: String(r.note ?? ""),
});

const toClockAudit = (r: Row): ClockAuditRecord => ({
  id: String(r.id),
  eventId: String(r.event_id),
  submissionId: String(r.submission_id),
  action: r.action === "delete" ? "delete" : r.action === "edit" ? "edit" : "add",
  before: r.before === null || r.before === undefined ? null : parse(r.before),
  after: r.after === null || r.after === undefined ? null : parse(r.after),
  reason: String(r.reason),
  at: String(r.at),
});

/** updateSubmission에서 바꿀 수 있는 항목 → [컬럼, jsonb 여부]. id·configToken은 바꾸지 않는다(파일 저장소와 동일). */
const PATCHABLE: Record<string, readonly [string, boolean]> = {
  configSnapshot: ["config_snapshot", true],
  name: ["name", false],
  phone: ["phone", false],
  address: ["address", false],
  sig: ["sig", false],
  signedAt: ["signed_at", false],
  insForm: ["ins_form", true],
  ownerSig: ["owner_sig", false],
  countersignedAt: ["countersigned_at", false],
  editedAt: ["edited_at", false],
};

export function createSqlStore(run: SqlRunner): ContractStore {
  let ready: Promise<void> | null = null;

  const ensureSchema = async () => {
    for (const ddl of SCHEMA) {
      try {
        await run(ddl);
      } catch (e) {
        // 서버가 동시에 처음 뜰 때 CREATE TABLE IF NOT EXISTS끼리 부딪히는 경우는 무시한다. 늦게 온 쪽은 먼저 온 쪽이
        // 테이블을 확정(commit)할 때까지 기다렸다가 "이미 있음" 오류를 받으므로, 이 오류 뒤에는 테이블이 이미 있다.
        // (실제 Postgres로 시험해서 확인한 코드: 42710 duplicate_object, 42P07 duplicate_table, 23505 unique_violation)
        const code = (e as { code?: string }).code;
        if (code !== "42710" && code !== "42P07" && code !== "23505" && code !== "42701") throw e; // 42701: 컬럼 추가끼리 부딪힘
      }
    }
  };
  /** 첫 호출에서 테이블을 만든다. 실패하면 다음 요청에서 다시 시도한다. */
  const q = async (text: string, params?: unknown[]): Promise<Row[]> => {
    ready ??= ensureSchema().catch((e) => {
      ready = null;
      throw e;
    });
    await ready;
    return run(text, params);
  };

  return {
    listConfigs: async () => (await q("SELECT * FROM contract_config ORDER BY created_at DESC")).map(toConfig),
    getConfig: async (token) => {
      const rows = await q("SELECT * FROM contract_config WHERE token = $1", [token]);
      return rows[0] ? toConfig(rows[0]) : null;
    },
    putConfig: async (rec) => {
      await q(
        `INSERT INTO contract_config (token, config, created_at, updated_at) VALUES ($1, $2::jsonb, $3, $4)
         ON CONFLICT (token) DO UPDATE SET config = EXCLUDED.config, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at`,
        [rec.token, json(rec.config), rec.createdAt, rec.updatedAt],
      );
    },
    deleteConfig: async (token) => (await q("DELETE FROM contract_config WHERE token = $1 RETURNING token", [token])).length > 0,

    getSettings: async () => {
      const rows = await q("SELECT * FROM company_settings WHERE id = 1");
      const r = rows[0];
      return r ? ({ company: parse(r.company), minWage: Number(r.min_wage), updatedAt: String(r.updated_at) } satisfies SettingsRecord) : null;
    },
    putSettings: async (rec) => {
      await q(
        `INSERT INTO company_settings (id, company, min_wage, updated_at) VALUES (1, $1::jsonb, $2, $3)
         ON CONFLICT (id) DO UPDATE SET company = EXCLUDED.company, min_wage = EXCLUDED.min_wage, updated_at = EXCLUDED.updated_at`,
        [json(rec.company), rec.minWage, rec.updatedAt],
      );
    },

    listSubmissions: async () => (await q("SELECT * FROM contract_submission ORDER BY signed_at DESC")).map(toSubmission),
    getSubmission: async (id) => {
      const rows = await q("SELECT * FROM contract_submission WHERE id = $1", [id]);
      return rows[0] ? toSubmission(rows[0]) : null;
    },
    getSubmissionByToken: async (token) => {
      const rows = await q("SELECT * FROM contract_submission WHERE config_token = $1", [token]);
      return rows[0] ? toSubmission(rows[0]) : null;
    },
    // config_token 유일 제약 덕분에 두 요청이 동시에 들어와도 한 건만 들어간다(나머지는 false).
    insertSubmission: async (rec) =>
      (
        await q(
          `INSERT INTO contract_submission
             (id, config_token, config_snapshot, name, phone, address, sig, signed_at, ins_form, owner_sig, countersigned_at, edited_at)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
           ON CONFLICT DO NOTHING RETURNING id`,
          [
            rec.id,
            rec.configToken,
            json(rec.configSnapshot),
            rec.name,
            rec.phone,
            rec.address,
            rec.sig,
            rec.signedAt,
            rec.insForm === null ? null : json(rec.insForm),
            rec.ownerSig,
            rec.countersignedAt,
            rec.editedAt,
          ],
        )
      ).length > 0,
    updateSubmission: async (id, patch) => {
      const sets: string[] = [];
      const params: unknown[] = [id];
      for (const [key, [col, isJson]] of Object.entries(PATCHABLE)) {
        const v = (patch as Record<string, unknown>)[key];
        if (v === undefined) continue;
        params.push(v === null ? null : isJson ? json(v) : v);
        sets.push(`${col} = $${params.length}${isJson ? "::jsonb" : ""}`);
      }
      const rows = sets.length
        ? await q(`UPDATE contract_submission SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params)
        : await q("SELECT * FROM contract_submission WHERE id = $1", [id]);
      return rows[0] ? toSubmission(rows[0]) : null;
    },
    deleteSubmission: async (id) => (await q("DELETE FROM contract_submission WHERE id = $1 RETURNING id", [id])).length > 0,

    listClockPins: async () => (await q("SELECT * FROM clock_pin")).map(toClockPin),
    getClockPin: async (id) => {
      const rows = await q("SELECT * FROM clock_pin WHERE submission_id = $1", [id]);
      return rows[0] ? toClockPin(rows[0]) : null;
    },
    putClockPin: async (rec) => {
      await q(
        `INSERT INTO clock_pin (submission_id, hash, salt, updated_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (submission_id) DO UPDATE SET hash = EXCLUDED.hash, salt = EXCLUDED.salt, updated_at = EXCLUDED.updated_at`,
        [rec.submissionId, rec.hash, rec.salt, rec.updatedAt],
      );
    },
    deleteClockPin: async (id) => (await q("DELETE FROM clock_pin WHERE submission_id = $1 RETURNING submission_id", [id])).length > 0,
    insertClockEvent: async (rec) => {
      await q("INSERT INTO clock_event (id, submission_id, kind, at, source, note) VALUES ($1, $2, $3, $4, $5, $6)", [rec.id, rec.submissionId, rec.kind, rec.at, rec.source, rec.note]);
    },
    listClockEvents: async (opts = {}) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.from) where.push(`at >= $${params.push(opts.from)}`);
      if (opts.to) where.push(`at < $${params.push(opts.to)}`);
      if (opts.submissionId) where.push(`submission_id = $${params.push(opts.submissionId)}`);
      const sql = `SELECT * FROM clock_event${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY at ASC, id ASC`;
      return (await q(sql, params)).map(toClockEvent);
    },
    lastClockEvents: async () => {
      const rows = await q("SELECT DISTINCT ON (submission_id) * FROM clock_event ORDER BY submission_id, at DESC, id DESC");
      return Object.fromEntries(rows.map((r) => [String(r.submission_id), toClockEvent(r)]));
    },

    getClockEvent: async (id) => {
      const rows = await q("SELECT * FROM clock_event WHERE id = $1", [id]);
      return rows[0] ? toClockEvent(rows[0]) : null;
    },
    updateClockEvent: async (id, patch) => {
      const cols: Record<string, string> = { kind: "kind", at: "at", source: "source", note: "note" };
      const sets: string[] = [];
      const params: unknown[] = [id];
      for (const [key, col] of Object.entries(cols)) {
        const v = (patch as Record<string, unknown>)[key];
        if (v === undefined) continue;
        sets.push(`${col} = $${params.push(v)}`);
      }
      const rows = sets.length ? await q(`UPDATE clock_event SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params) : await q("SELECT * FROM clock_event WHERE id = $1", [id]);
      return rows[0] ? toClockEvent(rows[0]) : null;
    },
    deleteClockEvent: async (id) => (await q("DELETE FROM clock_event WHERE id = $1 RETURNING id", [id])).length > 0,
    insertClockAudit: async (rec) => {
      await q("INSERT INTO clock_audit (id, event_id, submission_id, action, before, after, reason, at) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)", [
        rec.id,
        rec.eventId,
        rec.submissionId,
        rec.action,
        rec.before === null ? null : json(rec.before),
        rec.after === null ? null : json(rec.after),
        rec.reason,
        rec.at,
      ]);
    },
    listClockAudit: async (opts = {}) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.from) where.push(`at >= $${params.push(opts.from)}`);
      if (opts.to) where.push(`at < $${params.push(opts.to)}`);
      if (opts.submissionId) where.push(`submission_id = $${params.push(opts.submissionId)}`);
      const sql = `SELECT * FROM clock_audit${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY at ASC, id ASC`;
      return (await q(sql, params)).map(toClockAudit);
    },

    insertDeposit: async (rec) => {
      const rows = await q(
        `INSERT INTO deposit (id, amount, depositor, occurred_at, received_at, confirmed_at, memo, unparsed, dedupe_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
        [rec.id, rec.amount, rec.depositor, rec.occurredAt, rec.receivedAt, rec.confirmedAt, rec.memo, rec.unparsed === true, depositKey(rec)],
      );
      return rows.length > 0;
    },
    listDeposits: async (opts = {}) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.from) where.push(`occurred_at >= $${params.push(opts.from)}`);
      if (opts.to) where.push(`occurred_at < $${params.push(opts.to)}`);
      const sql = `SELECT * FROM deposit${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY occurred_at DESC, id DESC`;
      return (await q(sql, params)).map(toDeposit);
    },
    updateDeposit: async (id, patch) => {
      const sets: string[] = [];
      const params: unknown[] = [id];
      if (patch.confirmedAt !== undefined) sets.push(`confirmed_at = $${params.push(patch.confirmedAt)}`);
      if (patch.memo !== undefined) sets.push(`memo = $${params.push(patch.memo)}`);
      if (patch.receipt !== undefined) sets.push(`receipt = $${params.push(patch.receipt)}`);
      const rows = sets.length ? await q(`UPDATE deposit SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params) : await q("SELECT * FROM deposit WHERE id = $1", [id]);
      return rows[0] ? toDeposit(rows[0]) : null;
    },
    purgeDepositsBefore: async (before) => (await q("DELETE FROM deposit WHERE occurred_at < $1 RETURNING id", [before])).length,
    getDepositSettings: async (): Promise<DepositSettings> => {
      const r = (await q("SELECT * FROM deposit_setting WHERE id = 1"))[0];
      return { excludeNames: r ? parse<string[]>(r.exclude_names) : [], lastIngestAt: r ? str(r.last_ingest_at) : null };
    },
    putDepositExcludes: async (names) => {
      await q(
        `INSERT INTO deposit_setting (id, exclude_names) VALUES (1, $1::jsonb)
         ON CONFLICT (id) DO UPDATE SET exclude_names = EXCLUDED.exclude_names`,
        [json(names)],
      );
    },
    touchDepositIngest: async (at) => {
      await q(
        `INSERT INTO deposit_setting (id, last_ingest_at) VALUES (1, $1)
         ON CONFLICT (id) DO UPDATE SET last_ingest_at = EXCLUDED.last_ingest_at`,
        [at],
      );
    },

    getPayrollSettings: async () => {
      const r = (await q("SELECT * FROM payroll_setting WHERE id = 1"))[0];
      return r ? ({ ...parse<Omit<PayrollSettingsRecord, "updatedAt">>(r.data), updatedAt: String(r.updated_at) } satisfies PayrollSettingsRecord) : null;
    },
    putPayrollSettings: async (rec) => {
      const { updatedAt, ...data } = rec;
      await q(
        `INSERT INTO payroll_setting (id, data, updated_at) VALUES (1, $1::jsonb, $2)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [json(data), updatedAt],
      );
    },
    listPayslips: async (opts = {}) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.month) where.push(`month = $${params.push(opts.month)}`);
      if (opts.submissionId) where.push(`submission_id = $${params.push(opts.submissionId)}`);
      const sql = `SELECT * FROM payslip${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY month DESC, confirmed_at DESC`;
      return (await q(sql, params)).map((r) => parse<PayslipRecord>(r.data));
    },
    getPayslip: async (submissionId, month) => {
      const rows = await q("SELECT * FROM payslip WHERE submission_id = $1 AND month = $2", [submissionId, month]);
      return rows[0] ? parse<PayslipRecord>(rows[0].data) : null;
    },
    putPayslip: async (rec) => {
      await q(
        `INSERT INTO payslip (id, submission_id, month, data, confirmed_at) VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (submission_id, month) DO UPDATE SET id = EXCLUDED.id, data = EXCLUDED.data, confirmed_at = EXCLUDED.confirmed_at`,
        [rec.id, rec.submissionId, rec.month, json(rec), rec.confirmedAt],
      );
    },

    getNaverProbes: async () => {
      const r = (await q("SELECT * FROM naver_probe WHERE id = 1"))[0];
      const list = r ? parse<unknown>(r.data) : [];
      return Array.isArray(list) ? (list as NaverProbe[]) : [];
    },
    putNaverProbes: async (list) => {
      await q("INSERT INTO naver_probe (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", [JSON.stringify(list)]);
    },
    getClockGeo: async () => {
      const r = (await q("SELECT * FROM clock_geo_setting WHERE id = 1"))[0];
      return normalizeClockGeo(r ? { ...parse<Record<string, unknown>>(r.data), updatedAt: String(r.updated_at) } : null);
    },
    putClockGeo: async (rec) => {
      const v = normalizeClockGeo(rec);
      await q(
        `INSERT INTO clock_geo_setting (id, data, updated_at) VALUES (1, $1::jsonb, $2)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [json({ enabled: v.enabled, lat: v.lat, lng: v.lng, radiusM: v.radiusM }), v.updatedAt],
      );
    },

    getWeek: async (week) => {
      const r = (await q("SELECT * FROM weekly_schedule WHERE week = $1", [week]))[0];
      return normalizeWeek(r ? { ...parse<Record<string, unknown>>(r.data), updatedAt: String(r.updated_at) } : null, week);
    },
    putWeek: async (rec) => {
      const v = normalizeWeek(rec, rec.week);
      await q(
        `INSERT INTO weekly_schedule (week, data, updated_at) VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (week) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [v.week, json({ cells: v.cells, presets: v.presets }), v.updatedAt],
      );
    },

    getMonthLock: async (month) => {
      const r = (await q("SELECT * FROM month_lock WHERE month = $1", [month]))[0];
      return normalizeMonthLock(r ? { ...parse<Record<string, unknown>>(r.data), updatedAt: String(r.updated_at) } : null, month);
    },
    putMonthLock: async (rec) => {
      const v = normalizeMonthLock(rec, rec.month);
      await q(
        `INSERT INTO month_lock (month, data, updated_at) VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (month) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [v.month, json({ locked: v.locked, history: v.history }), v.updatedAt],
      );
    },
    listMonthLocks: async () => (await q("SELECT * FROM month_lock ORDER BY month")).map((r) => normalizeMonthLock({ ...parse<Record<string, unknown>>(r.data), updatedAt: String(r.updated_at) }, String(r.month))),

    insertReservation: async (rec) => {
      await q("INSERT INTO reservation (id, status, date, created_at, data) VALUES ($1, $2, $3, $4, $5::jsonb)", [rec.id, rec.status, rec.date, rec.createdAt, json(rec)]);
    },
    getReservation: async (id) => {
      const r = (await q("SELECT data FROM reservation WHERE id = $1", [id]))[0];
      return r ? normalizeReservation(parse(r.data)) : null;
    },
    updateReservation: async (rec) => {
      await q("UPDATE reservation SET status = $2, date = $3, data = $4::jsonb WHERE id = $1", [rec.id, rec.status, rec.date, json(rec)]);
    },
    deleteReservation: async (id) => (await q("DELETE FROM reservation WHERE id = $1 RETURNING id", [id])).length > 0,
    listReservations: async (opts = {}) => {
      const rows = opts.status ? await q("SELECT data FROM reservation WHERE status = $1", [opts.status]) : await q("SELECT data FROM reservation");
      return rows.map((r) => normalizeReservation(parse(r.data))).filter((r): r is Reservation => r !== null).sort(compareReservations);
    },

    insertRequest: async (rec) => {
      await q("INSERT INTO schedule_request (id, submission_id, status, created_at, data) VALUES ($1, $2, $3, $4, $5::jsonb)", [rec.id, rec.submissionId, rec.status, rec.createdAt, json(rec)]);
    },
    getRequest: async (id) => {
      const r = (await q("SELECT data FROM schedule_request WHERE id = $1", [id]))[0];
      return r ? normalizeRequest(parse(r.data)) : null;
    },
    updateRequest: async (rec) => {
      await q("UPDATE schedule_request SET status = $2, data = $3::jsonb WHERE id = $1", [rec.id, rec.status, json(rec)]);
    },
    listRequests: async (opts = {}) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (opts.submissionId) where.push(`submission_id = $${params.push(opts.submissionId)}`);
      if (opts.status) where.push(`status = $${params.push(opts.status)}`);
      const sql = `SELECT data FROM schedule_request${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC, id DESC LIMIT 500`;
      return (await q(sql, params)).map((r) => normalizeRequest(parse(r.data))).filter((r): r is ScheduleRequest => r !== null);
    },

    getAttempt: async (key) => {
      const r = (await q("SELECT * FROM login_attempt WHERE key = $1", [key]))[0];
      // bigint는 드라이버에 따라 문자열로 오므로 숫자로 바꾼다.
      return r ? ({ key: String(r.key), count: Number(r.count), firstAt: Number(r.first_at), lockedUntil: Number(r.locked_until) } satisfies LoginAttempt) : null;
    },
    putAttempt: async (a) => {
      await q(
        `INSERT INTO login_attempt (key, count, first_at, locked_until) VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, first_at = EXCLUDED.first_at, locked_until = EXCLUDED.locked_until`,
        [a.key, a.count, a.firstAt, a.lockedUntil],
      );
    },
    clearAttempt: async (key) => {
      await q("DELETE FROM login_attempt WHERE key = $1", [key]);
    },
  };
}
