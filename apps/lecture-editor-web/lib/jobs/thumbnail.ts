import { spawn } from "node:child_process";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { jobWorkDir } from "./registry";

function ffmpegBin(): string {
  return process.env.FFMPEG_BIN || "ffmpeg";
}

function thumbnailDir(jobId: string): string {
  return path.join(jobWorkDir(jobId), "thumbnails");
}

/** 세그먼트 시작 시각이 바뀌면(수정 지시로 구간 경계가 당겨진 경우) 파일명도 함께
 * 바뀌어 과거 썸네일이 낡은 채로 재사용되지 않도록, 시작 시각을 파일명에 포함한다. */
function thumbnailPath(jobId: string, segmentId: number, startSeconds: number): string {
  const startKey = Math.round(startSeconds * 1000);
  return path.join(thumbnailDir(jobId), `${segmentId}-${startKey}.jpg`);
}

/** ffmpeg로 source 영상의 startSeconds 지점 프레임 1장을 추출해 썸네일로 캐싱한다.
 * 이미 캐싱돼 있으면 재생성하지 않는다. */
export async function ensureSegmentThumbnail(
  jobId: string,
  segmentId: number,
  sourcePath: string,
  startSeconds: number,
): Promise<Buffer | null> {
  const outPath = thumbnailPath(jobId, segmentId, startSeconds);

  const cached = await readFile(outPath).catch(() => null);
  if (cached) return cached;

  await mkdir(thumbnailDir(jobId), { recursive: true });

  const seekSeconds = Math.max(0, startSeconds);
  const ok = await new Promise<boolean>((resolve) => {
    const child = spawn(ffmpegBin(), [
      "-y",
      "-ss",
      String(seekSeconds),
      "-i",
      sourcePath,
      "-frames:v",
      "1",
      "-vf",
      "scale=240:-2",
      outPath,
    ]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });

  if (!ok) return null;
  const generated = await stat(outPath).catch(() => null);
  if (!generated) return null;
  return readFile(outPath);
}
