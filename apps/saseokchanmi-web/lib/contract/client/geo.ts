/** 브라우저(기기) 위치 읽기. 출근 위치 확인과 관리자의 "매장 위치 저장"에서 같이 쓴다. */

export type PositionRead = { ok: true; lat: number; lng: number; accuracy: number } | { ok: false; error: string };

export function readPosition(timeoutMs = 12_000): Promise<PositionRead> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve({ ok: false, error: "이 기기에서는 위치 확인을 사용할 수 없습니다. 사장님께 말씀해 주세요." });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          resolve({ ok: false, error: "위치 권한이 꺼져 있습니다. 주소창 왼쪽 자물쇠(사이트 설정)에서 위치를 '허용'으로 바꾼 뒤 다시 눌러 주세요." });
        } else {
          resolve({ ok: false, error: "위치를 확인하지 못했습니다. 잠시 후 다시 눌러 주세요. 계속 안 되면 사장님께 말씀해 주세요." });
        }
      },
      // 캐시된 예전 위치로 통과하지 않도록 항상 새로 읽는다.
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}
