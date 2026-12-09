import { spawn } from "node:child_process";
import path from "node:path";
import { readFile } from "node:fs/promises";

import { appendLog, getJob, jobWorkDir, saveJob, setStatus } from "./registry";

function pythonBin(): string {
  return process.env.LECTURE_EDITOR_PYTHON || "python3";
}

function editorDir(): string {
  // 배포 시에는 LECTURE_EDITOR_DIR을 반드시 설정한다(.env.example 참고).
  // 이 fallback은 로컬 개발 편의용이며, process.cwd() 동적 경로 조합이 Next.js 빌드 시
  // 파일 트레이싱을 혼란스럽게 만들 수 있어 turbopackIgnore로 명시적으로 표시한다.
  return (
    process.env.LECTURE_EDITOR_DIR ||
    path.join(/* turbopackIgnore: true */ process.cwd(), "..", "lecture-auto-editor")
  );
}

function whisperModel(): string {
  return process.env.WHISPER_MODEL || "small";
}

/** apps/lecture-auto-editor/output 폴더 안에 source.edl.json / source.review.txt를 만들도록
 * 원본 파일을 항상 "source<확장자>"로 고정 저장한다(analyze.py의 _stem_paths와 맞물리는 규칙) —
 * 사용자가 올린 원본 파일명(공백·특수문자·한글 등)이 CLI 인자/경로에 그대로 들어가는 걸 피한다. */
export function fixedSourceFilename(originalFilename: string): string {
  const ext = path.extname(originalFilename) || ".mp4";
  return `source${ext}`;
}

function outputDir(jobId: string): string {
  return path.join(jobWorkDir(jobId), "output");
}

function edlPath(jobId: string, sourceFilename: string): string {
  const stem = path.basename(sourceFilename, path.extname(sourceFilename));
  return path.join(outputDir(jobId), `${stem}.edl.json`);
}

function reviewPath(jobId: string, sourceFilename: string): string {
  const stem = path.basename(sourceFilename, path.extname(sourceFilename));
  return path.join(outputDir(jobId), `${stem}.review.txt`);
}

function finalPath(jobId: string): string {
  return path.join(jobWorkDir(jobId), "final.mp4");
}

interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runCli(args: string[], jobId: string): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin(), ["-m", "lecture_editor", ...args], {
      cwd: editorDir(),
      env: process.env,
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      void appendLog(jobId, text.trim());
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function readTextIfExists(p: string): Promise<string | undefined> {
  try {
    return await readFile(p, "utf-8");
  } catch {
    return undefined;
  }
}

/** 업로드 직후 자동으로 analyze까지 실행하고, 사람이 구간별 검토 화면에서 승인할 때까지
 * 멈춘다(바로 render까지 가지 않음) — review.txt 하나만으로는 수백 개를 렌더링 전에
 * 빠르게 훑어보기 어렵다는 점을 보완하기 위한 검토 단계(Vrew 참고). */
export async function processNewJob(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job) return;

  try {
    await setStatus(jobId, "analyzing");
    const analyzeResult = await runCli(
      ["analyze", job.sourcePath, "--out-dir", outputDir(jobId), "--lang", "ko", "--model", whisperModel()],
      jobId,
    );
    if (analyzeResult.code !== 0) {
      throw new Error(`음성 분석 실패:\n${analyzeResult.stderr || analyzeResult.stdout}`);
    }

    const sourceFilename = path.basename(job.sourcePath);
    const edl = edlPath(jobId, sourceFilename);
    const review = reviewPath(jobId, sourceFilename);

    const current = await getJob(jobId);
    if (!current) return;
    current.edlPath = edl;
    current.reviewPath = review;
    current.reviewText = await readTextIfExists(review);
    current.status = "review";
    await saveJob(current);
  } catch (err) {
    await setStatus(jobId, "error", err instanceof Error ? err.message : String(err));
  }
}

/** 검토 화면에서 "승인하고 렌더링 시작"을 누르면 호출된다. */
export async function approveAndRender(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !job.edlPath) return;

  try {
    await setStatus(jobId, "rendering");
    const renderResult = await runCli(["render", job.edlPath, "--out", finalPath(jobId)], jobId);
    if (renderResult.code !== 0) {
      throw new Error(`렌더링 실패:\n${renderResult.stderr || renderResult.stdout}`);
    }

    const done = await getJob(jobId);
    if (!done) return;
    done.finalPath = finalPath(jobId);
    done.status = "done";
    await saveJob(done);
  } catch (err) {
    await setStatus(jobId, "error", err instanceof Error ? err.message : String(err));
  }
}

/** 자연어 수정 지시를 반영한다. 아직 한 번도 렌더링한 적이 없는(최초 검토 단계) 수정이면
 * 바로 재렌더링하지 않고 검토 화면으로 돌아가 다시 확인할 수 있게 한다 — 이미 완성 영상을
 * 본 뒤의 수정(재렌더링 1회뿐이라 비용이 작음)과 달리, 검토 단계의 반복 수정마다 매번
 * 전체 렌더링을 돌리면 수백 개 처리 시 비용이 커지기 때문이다. */
export async function processRevision(jobId: string, instruction: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !job.edlPath) return;
  const hadFinalAlready = Boolean(job.finalPath);

  try {
    await setStatus(jobId, "revising");
    const reviseResult = await runCli(["revise", job.edlPath, instruction], jobId);
    if (reviseResult.code !== 0) {
      throw new Error(`수정 반영 실패:\n${reviseResult.stderr || reviseResult.stdout}`);
    }

    const sourceFilename = path.basename(job.sourcePath);
    const review = reviewPath(jobId, sourceFilename);
    const afterRevise = await getJob(jobId);
    if (!afterRevise) return;
    afterRevise.reviewText = await readTextIfExists(review);
    afterRevise.revisions.push({
      instruction,
      appliedAt: new Date().toISOString(),
      summary: reviseResult.stdout.trim(),
    });
    await saveJob(afterRevise);

    if (!hadFinalAlready) {
      await setStatus(jobId, "review");
      return;
    }

    await setStatus(jobId, "rendering");
    const renderResult = await runCli(["render", job.edlPath, "--out", finalPath(jobId)], jobId);
    if (renderResult.code !== 0) {
      throw new Error(`렌더링 실패:\n${renderResult.stderr || renderResult.stdout}`);
    }

    const done = await getJob(jobId);
    if (!done) return;
    done.finalPath = finalPath(jobId);
    done.status = "done";
    await saveJob(done);
  } catch (err) {
    await setStatus(jobId, "error", err instanceof Error ? err.message : String(err));
  }
}
