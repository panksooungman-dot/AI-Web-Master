import fs from "node:fs/promises";
import path from "node:path";
import { normalizeClockGeo, type ClockGeoSettings } from "../clock-geo";
import type { NaverProbe } from "../naver-probe";
import { normalizeRequest, type ScheduleRequest } from "../requests";
import { normalizeMonthLock, type MonthLock } from "../month-lock";
import { compareReservations, normalizeReservation, type Reservation } from "../reservation";
import { normalizeWeek, type WeekRecord } from "../weekly";
import { depositKey } from "../deposit";
import type { ClockAuditRecord, ClockEventRecord, ClockPinRecord, ConfigRecord, ContractStore, DepositRecord, DepositSettings, LoginAttempt, PayrollSettingsRecord, PayslipRecord, SettingsRecord, SubmissionRecord } from "./store";

/**
 * 파일/메모리 저장소 (개발·테스트용). 전체 데이터를 JSON 하나로 보관하고,
 * 모든 읽기-수정-쓰기를 한 줄로 직렬화해서 동시 요청에도 서로 덮어쓰지 않게 한다.
 * 운영(서버리스)에서는 디스크가 영구 저장되지 않으므로 쓰지 않는다(store 선택 로직 참고).
 */

export interface DbShape {
  configs: Record<string, ConfigRecord>;
  settings: SettingsRecord | null;
  submissions: Record<string, SubmissionRecord>;
  attempts: Record<string, LoginAttempt>;
  clockPins: Record<string, ClockPinRecord>;
  clockEvents: Record<string, ClockEventRecord>;
  clockAudit: Record<string, ClockAuditRecord>;
  payrollSettings: PayrollSettingsRecord | null;
  /** 키: `${submissionId}:${month}` */
  payslips: Record<string, PayslipRecord>;
  deposits: Record<string, DepositRecord>;
  depositSettings: DepositSettings;
  /** 오래된 저장 파일에는 없을 수 있다(없으면 꺼진 기본값). */
  clockGeo?: ClockGeoSettings;
  naverProbes?: NaverProbe[];
  /** 주간 근무표. 키는 그 주 월요일. 오래된 저장 파일에는 없을 수 있다. */
  weeks?: Record<string, WeekRecord>;
  /** 월 마감. 키는 "YYYY-MM". 오래된 저장 파일에는 없을 수 있다. */
  monthLocks?: Record<string, MonthLock>;
  /** 예약. 키는 예약 id. 오래된 저장 파일에는 없을 수 있다. */
  reservations?: Record<string, Reservation>;
  /** 직원 신청. 키는 신청 id. 오래된 저장 파일에는 없을 수 있다. */
  requests?: Record<string, ScheduleRequest>;
}

export const emptyDb = (): DbShape => ({ configs: {}, settings: null, submissions: {}, attempts: {}, clockPins: {}, clockEvents: {}, clockAudit: {}, payrollSettings: null, payslips: {}, deposits: {}, depositSettings: { excludeNames: [], lastIngestAt: null } });

export interface Backend {
  read(): Promise<DbShape>;
  write(db: DbShape): Promise<void>;
}

export function memoryBackend(): Backend {
  let db = emptyDb();
  return {
    read: async () => structuredClone(db),
    write: async (next) => {
      db = structuredClone(next);
    },
  };
}

export function fileBackend(file: string): Backend {
  return {
    async read() {
      try {
        const raw = await fs.readFile(file, "utf-8");
        return { ...emptyDb(), ...JSON.parse(raw) } as DbShape;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return emptyDb();
        throw e;
      }
    },
    async write(db) {
      await fs.mkdir(path.dirname(file), { recursive: true });
      // 임시 파일에 쓴 뒤 교체해서, 쓰는 도중 중단돼도 기존 파일이 깨지지 않게 한다.
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(db, null, 2), { encoding: "utf-8", mode: 0o600 });
      await fs.rename(tmp, file);
    },
  };
}

export function createStore(backend: Backend): ContractStore {
  let chain: Promise<unknown> = Promise.resolve();
  /** 읽기-수정-쓰기를 한 줄로 실행한다. 이전 작업이 실패해도 다음 작업은 계속 진행한다. */
  const mutate = <T>(fn: (db: DbShape) => T | Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const db = await backend.read();
      const before = JSON.stringify(db);
      const result = await fn(db);
      if (JSON.stringify(db) !== before) await backend.write(db);
      return result;
    });
    chain = run.catch(() => undefined);
    return run;
  };
  const read = <T>(fn: (db: DbShape) => T): Promise<T> => mutate((db) => fn(db));

  return {
    listConfigs: () => read((db) => Object.values(db.configs).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    getConfig: (token) => read((db) => db.configs[token] ?? null),
    putConfig: (rec) => mutate((db) => void (db.configs[rec.token] = rec)),
    deleteConfig: (token) =>
      mutate((db) => {
        if (!db.configs[token]) return false;
        delete db.configs[token];
        return true;
      }),

    getSettings: () => read((db) => db.settings),
    putSettings: (rec) => mutate((db) => void (db.settings = rec)),

    listSubmissions: () => read((db) => Object.values(db.submissions).sort((a, b) => b.signedAt.localeCompare(a.signedAt))),
    getSubmission: (id) => read((db) => db.submissions[id] ?? null),
    getSubmissionByToken: (token) => read((db) => Object.values(db.submissions).find((s) => s.configToken === token) ?? null),
    insertSubmission: (rec) =>
      mutate((db) => {
        if (Object.values(db.submissions).some((s) => s.configToken === rec.configToken)) return false;
        db.submissions[rec.id] = rec;
        return true;
      }),
    updateSubmission: (id, patch) =>
      mutate((db) => {
        const cur = db.submissions[id];
        if (!cur) return null;
        db.submissions[id] = { ...cur, ...patch, id: cur.id, configToken: cur.configToken };
        return db.submissions[id];
      }),
    deleteSubmission: (id) =>
      mutate((db) => {
        if (!db.submissions[id]) return false;
        delete db.submissions[id];
        return true;
      }),

    listClockPins: () => read((db) => Object.values(db.clockPins)),
    getClockPin: (id) => read((db) => db.clockPins[id] ?? null),
    putClockPin: (rec) => mutate((db) => void (db.clockPins[rec.submissionId] = rec)),
    deleteClockPin: (id) =>
      mutate((db) => {
        if (!db.clockPins[id]) return false;
        delete db.clockPins[id];
        return true;
      }),
    insertClockEvent: (rec) => mutate((db) => void (db.clockEvents[rec.id] = rec)),
    listClockEvents: (opts = {}) =>
      read((db) =>
        Object.values(db.clockEvents)
          .filter((e) => (!opts.from || e.at >= opts.from) && (!opts.to || e.at < opts.to) && (!opts.submissionId || e.submissionId === opts.submissionId))
          .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
      ),
    lastClockEvents: () =>
      read((db) => {
        const last: Record<string, ClockEventRecord> = {};
        for (const e of Object.values(db.clockEvents)) {
          const cur = last[e.submissionId];
          if (!cur || e.at > cur.at || (e.at === cur.at && e.id > cur.id)) last[e.submissionId] = e;
        }
        return last;
      }),

    getClockEvent: (id) => read((db) => db.clockEvents[id] ?? null),
    updateClockEvent: (id, patch) =>
      mutate((db) => {
        const cur = db.clockEvents[id];
        if (!cur) return null;
        db.clockEvents[id] = { ...cur, ...patch, id: cur.id, submissionId: cur.submissionId };
        return db.clockEvents[id];
      }),
    deleteClockEvent: (id) =>
      mutate((db) => {
        if (!db.clockEvents[id]) return false;
        delete db.clockEvents[id];
        return true;
      }),
    insertClockAudit: (rec) => mutate((db) => void (db.clockAudit[rec.id] = rec)),
    listClockAudit: (opts = {}) =>
      read((db) =>
        Object.values(db.clockAudit)
          .filter((a) => (!opts.from || a.at >= opts.from) && (!opts.to || a.at < opts.to) && (!opts.submissionId || a.submissionId === opts.submissionId))
          .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
      ),

    getPayrollSettings: () => read((db) => db.payrollSettings),
    putPayrollSettings: (rec) => mutate((db) => void (db.payrollSettings = rec)),
    listPayslips: (opts = {}) =>
      read((db) =>
        Object.values(db.payslips)
          .filter((p) => (!opts.month || p.month === opts.month) && (!opts.submissionId || p.submissionId === opts.submissionId))
          .sort((a, b) => b.month.localeCompare(a.month) || b.confirmedAt.localeCompare(a.confirmedAt)),
      ),
    getPayslip: (submissionId, month) => read((db) => db.payslips[`${submissionId}:${month}`] ?? null),
    putPayslip: (rec) => mutate((db) => void (db.payslips[`${rec.submissionId}:${rec.month}`] = rec)),

    insertDeposit: (rec) =>
      mutate((db) => {
        const key = depositKey(rec);
        if (key !== null && Object.values(db.deposits ?? {}).some((d) => depositKey(d) === key)) return false;
        db.deposits = { ...(db.deposits ?? {}), [rec.id]: rec };
        return true;
      }),
    listDeposits: (opts = {}) =>
      read((db) =>
        Object.values(db.deposits ?? {})
          .filter((d) => (!opts.from || d.occurredAt >= opts.from) && (!opts.to || d.occurredAt < opts.to))
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id)),
      ),
    updateDeposit: (id, patch) =>
      mutate((db) => {
        const cur = db.deposits?.[id];
        if (!cur) return null;
        const merged = { ...cur, ...(patch.confirmedAt !== undefined ? { confirmedAt: patch.confirmedAt } : {}), ...(patch.memo !== undefined ? { memo: patch.memo } : {}) };
        const { receipt: prev, ...rest } = merged;
        const receipt = patch.receipt === undefined ? prev : (patch.receipt ?? undefined);
        db.deposits[id] = receipt ? { ...rest, receipt } : rest;
        return db.deposits[id];
      }),
    purgeDepositsBefore: (before) =>
      mutate((db) => {
        const keep = Object.entries(db.deposits ?? {}).filter(([, d]) => d.occurredAt >= before);
        const removed = Object.keys(db.deposits ?? {}).length - keep.length;
        db.deposits = Object.fromEntries(keep);
        return removed;
      }),
    getDepositSettings: () => read((db) => ({ excludeNames: [...(db.depositSettings?.excludeNames ?? [])], lastIngestAt: db.depositSettings?.lastIngestAt ?? null })),
    putDepositExcludes: (names) => mutate((db) => void (db.depositSettings = { lastIngestAt: db.depositSettings?.lastIngestAt ?? null, excludeNames: [...names] })),
    touchDepositIngest: (at) => mutate((db) => void (db.depositSettings = { excludeNames: db.depositSettings?.excludeNames ?? [], lastIngestAt: at })),

    getNaverProbes: () => read((db) => db.naverProbes ?? []),
    putNaverProbes: (list) => mutate((db) => void (db.naverProbes = list)),
    getClockGeo: () => read((db) => normalizeClockGeo(db.clockGeo)),
    putClockGeo: (rec) => mutate((db) => void (db.clockGeo = normalizeClockGeo(rec))),

    getWeek: (week) => read((db) => normalizeWeek(db.weeks?.[week], week)),
    putWeek: (rec) =>
      mutate((db) => {
        const w = normalizeWeek(rec, rec.week);
        db.weeks = { ...(db.weeks ?? {}), [rec.week]: w };
      }),

    getMonthLock: (month) => read((db) => normalizeMonthLock(db.monthLocks?.[month], month)),
    putMonthLock: (rec) => mutate((db) => void (db.monthLocks = { ...(db.monthLocks ?? {}), [rec.month]: normalizeMonthLock(rec, rec.month) })),
    listMonthLocks: () => read((db) => Object.keys(db.monthLocks ?? {}).sort().map((m) => normalizeMonthLock(db.monthLocks?.[m], m))),

    insertReservation: (rec) => mutate((db) => void (db.reservations = { ...(db.reservations ?? {}), [rec.id]: rec })),
    getReservation: (id) => read((db) => normalizeReservation(db.reservations?.[id])),
    updateReservation: (rec) => mutate((db) => void (db.reservations = { ...(db.reservations ?? {}), [rec.id]: rec })),
    deleteReservation: (id) =>
      mutate((db) => {
        if (!db.reservations?.[id]) return false;
        const rest = { ...db.reservations };
        delete rest[id];
        db.reservations = rest;
        return true;
      }),
    listReservations: (opts = {}) =>
      read((db) =>
        Object.values(db.reservations ?? {})
          .map((r) => normalizeReservation(r))
          .filter((r): r is Reservation => r !== null && (!opts.status || r.status === opts.status))
          .sort(compareReservations),
      ),

    insertRequest: (rec) => mutate((db) => void (db.requests = { ...(db.requests ?? {}), [rec.id]: rec })),
    getRequest: (id) => read((db) => normalizeRequest(db.requests?.[id])),
    updateRequest: (rec) => mutate((db) => void (db.requests = { ...(db.requests ?? {}), [rec.id]: rec })),
    listRequests: (opts = {}) =>
      read((db) =>
        Object.values(db.requests ?? {})
          .map(normalizeRequest)
          .filter((r): r is ScheduleRequest => r !== null && (!opts.submissionId || r.submissionId === opts.submissionId) && (!opts.status || r.status === opts.status))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)),
      ),

    getAttempt: (key) => read((db) => db.attempts[key] ?? null),
    putAttempt: (a) => mutate((db) => void (db.attempts[a.key] = a)),
    clearAttempt: (key) => mutate((db) => void delete db.attempts[key]),
  };
}

export const createMemoryStore = (): ContractStore => createStore(memoryBackend());
export const createFileStore = (dir: string): ContractStore => createStore(fileBackend(path.join(dir, "contract-db.json")));
