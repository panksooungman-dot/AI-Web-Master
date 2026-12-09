# Railway 등 "항상 켜져 있는 서버"용 배포 이미지.
# 이 앱은 영상 업로드 후 python3 -m lecture_editor(apps/lecture-auto-editor)를 자식 프로세스로
# 실행해 ffmpeg 렌더링을 한다 — Vercel 같은 서버리스 환경의 실행시간 제한과 맞지 않아
# 상시 서버(컨테이너)에 Node + Python + ffmpeg를 한 이미지에 같이 담는다.
#
# 빌드 컨텍스트: 이 Dockerfile이 있는 폴더(deploy/) 자신 — lecture-auto-editor/,
# lecture-editor-web/ 두 폴더가 이 폴더 바로 아래 나란히 있어야 한다
# (deploy.sh가 두 앱 소스를 여기로 복사해 둔 뒤 빌드한다. 원본 apps/* 구조를
# 그대로 두면서도 Docker COPY가 상위 폴더를 벗어나지 못하는 제약을 피하기 위함).

FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv python3-pip ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ---- Python 패키지 (lecture_editor CLI) ----
# render 서브커맨드만 써도 cli.py가 pipeline.py(→faster-whisper, opencv)를 모듈
# 상단에서 import하므로, analyze를 직접 쓰지 않아도 이 의존성들이 설치돼 있어야 한다.
COPY lecture-auto-editor /app/lecture-auto-editor
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir /app/lecture-auto-editor

# ---- Next.js 웹앱 ----
COPY lecture-editor-web /app/web
WORKDIR /app/web
RUN npm install && npm run build

ENV LECTURE_EDITOR_DIR=/app/lecture-auto-editor
ENV LECTURE_EDITOR_PYTHON=/opt/venv/bin/python3
ENV DATA_DIR=/app/data
ENV NODE_ENV=production

EXPOSE 4000
# Railway가 주입하는 $PORT를 우선 쓰고, 없으면 4000(로컬 docker run 테스트용).
CMD ["sh", "-c", "npx next start -p ${PORT:-4000}"]
