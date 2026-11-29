/**
 * 포스기(Windows)에서 파일 하나만 실행하면 입금 확인 도우미가 전부 설정되는 통합 설치 파일(.bat).
 * - 부팅 시 입금 확인 화면 자동 실행(autostart)
 * - 큰 입금 알림 창을 포스 프로그램 위로 올리는 도우미(raise-script)
 * 두 파일의 단계를 그대로 이어 붙이므로 따로 실행해도 결과는 같다. 안내 문구는 코드페이지 문제를 피하려고 영문 ASCII만 쓴다.
 */
import { autostartSteps } from "./autostart";
import { raiseSteps } from "./raise-script";

export function buildPosSetupBat(origin: string): string | null {
  const auto = autostartSteps(origin);
  if (!auto) return null;
  const lines = [
    "@echo off",
    "setlocal",
    ...auto,
    ...raiseSteps(),
    "echo.",
    "echo Done. Both settings are installed:",
    "echo  1) The deposit screen opens automatically when this PC starts.",
    "echo  2) The big deposit alert appears above the POS program.",
    "echo To turn them off: press Win+R, type shell:startup, and delete 'Deposit Check' and 'Deposit Raise'.",
    "pause",
  ];
  return lines.join("\r\n") + "\r\n";
}
