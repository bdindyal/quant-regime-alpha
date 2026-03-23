#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="${ROOT_DIR}/backend"

if [ ! -d "${BACKEND_DIR}/.venv" ]; then
  python3 -m venv "${BACKEND_DIR}/.venv"
fi

source "${BACKEND_DIR}/.venv/bin/activate"
pip install -e "${BACKEND_DIR}"

# Ensure a stale local API listener doesn't keep old code/warnings alive.
EXISTING_PID="$(lsof -tiTCP:8000 -sTCP:LISTEN 2>/dev/null || true)"
if [ -n "${EXISTING_PID}" ]; then
  kill "${EXISTING_PID}" 2>/dev/null || true
  sleep 0.2
fi

python -m uvicorn api:app --reload --port 8000 --app-dir "${BACKEND_DIR}" &
API_PID=$!

cleanup() {
  kill "${API_PID}" 2>/dev/null || true
}
trap cleanup EXIT

npm run dev
