#!/usr/bin/env bash
# Railway에 lecture-editor-web(+lecture-auto-editor)을 배포하는 1회성 스크립트.
#
# 전제 조건:
#   - 이 세션 환경의 Network secrets에 backboard.railway.com 호스트로 Railway
#     Account Token(scope: 계정 전체, "No workspace")이 등록되어 있어야 한다.
#     (등록은 claude.ai 환경 설정 > Network secrets에서, 이 스크립트가 아니라
#     세션 바깥에서 사람이 직접 한다. 등록 후에는 "새 세션"에서만 적용된다.)
#   - docker는 필요 없다 — Railway가 원격 빌드 서버에서 Dockerfile을 빌드한다.
#   - Railway CLI(@railway/cli)가 없으면 이 스크립트가 npm으로 설치한다.
#
# 사용법: apps/lecture-editor-web/deploy 폴더에서 또는 아무 데서나
#   RAILWAY_API_TOKEN=아무값(프록시가 실제 토큰으로 치환함) bash deploy.sh

set -euo pipefail

if [ -z "${RAILWAY_API_TOKEN:-}" ]; then
  echo "RAILWAY_API_TOKEN 환경변수가 비어 있습니다." >&2
  echo "Network secrets(backboard.railway.com)가 적용된 세션에서, 아무 값이나 넣어 실행하세요:" >&2
  echo '  RAILWAY_API_TOKEN=x bash deploy.sh' >&2
  exit 1
fi
export RAILWAY_API_TOKEN

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"           # apps/lecture-editor-web
REPO_ROOT="$(cd "$APP_ROOT/../.." && pwd)"

if ! command -v railway >/dev/null 2>&1; then
  echo "Railway CLI 설치 중..."
  npm install -g @railway/cli
fi

echo "Railway 계정 확인 중..."
railway whoami

CTX="$(mktemp -d)"
echo "빌드 컨텍스트 구성: $CTX"
cp -r "$REPO_ROOT/apps/lecture-auto-editor" "$CTX/lecture-auto-editor"
cp -r "$APP_ROOT" "$CTX/lecture-editor-web"
find "$CTX/lecture-auto-editor" -name '__pycache__' -o -name '*.egg-info' | xargs -r rm -rf
rm -rf "$CTX/lecture-auto-editor/.venv"
rm -rf "$CTX/lecture-editor-web/node_modules" "$CTX/lecture-editor-web/.next" "$CTX/lecture-editor-web/deploy"
cp "$SCRIPT_DIR/Dockerfile" "$CTX/Dockerfile"
# 웹앱 tsconfig.json이 모노레포 루트의 ../../tsconfig.base.json을 extends 하는데,
# 빌드 컨텍스트에는 루트가 없으므로 웹앱 폴더 안으로 복사하고 경로를 맞춘다.
cp "$REPO_ROOT/tsconfig.base.json" "$CTX/lecture-editor-web/tsconfig.base.json"
sed -i 's#"../../tsconfig.base.json"#"./tsconfig.base.json"#' "$CTX/lecture-editor-web/tsconfig.json"

PROJECT_NAME="${RAILWAY_PROJECT_NAME:-lecture-editor-demo}"
ACCESS_PASSWORD="${DEMO_ACCESS_PASSWORD:-$(python3 -c 'import secrets; print(secrets.token_hex(4))')}"

cd "$CTX"

if [ ! -d .railway ]; then
  echo "Railway 프로젝트 생성: $PROJECT_NAME"
  railway init --name "$PROJECT_NAME" --json
fi

# 서비스가 하나도 없으면 `railway variable set`/`railway up`이 실패하므로 먼저 만든다.
SERVICE_NAME="${RAILWAY_SERVICE_NAME:-lecture-editor-web}"
echo "서비스 생성: $SERVICE_NAME"
railway add --service "$SERVICE_NAME" --variables "ACCESS_PASSWORD=${ACCESS_PASSWORD}" --variables "WHISPER_MODEL=${WHISPER_MODEL:-small}" --variables "PORT=4000"
railway service link "$SERVICE_NAME"

echo "환경변수 설정..."
railway variable set "ACCESS_PASSWORD=${ACCESS_PASSWORD}"
railway variable set "WHISPER_MODEL=${WHISPER_MODEL:-small}"

echo "배포 중 (railway up, 몇 분 걸릴 수 있습니다)..."
railway up --ci --service "$SERVICE_NAME"

echo "도메인 생성..."
railway domain --port 4000

echo ""
echo "=================================================="
echo " 배포 완료"
echo "=================================================="
echo "접속 비밀번호: ${ACCESS_PASSWORD}"
echo "위에 출력된 도메인(https://...up.railway.app)으로 접속해 비밀번호를 입력하세요."
