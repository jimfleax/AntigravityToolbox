#!/usr/bin/env bash

# ==============================================================================
# Antigravity Conversations - Multi-Server Runner
# Concurrently runs the backend API (server) and Vite frontend (client).
# Supports -l/--lint, -p/--prettify, and graceful shutdown on SIGINT/SIGTERM.
# ==============================================================================

set -o pipefail

# ANSI color codes
readonly BLUE='\033[1;34m'
readonly GREEN='\033[1;32m'
readonly YELLOW='\033[1;33m'
readonly RED='\033[1;31m'
readonly CYAN='\033[1;36m'
readonly BOLD='\033[1m'
readonly NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="${SCRIPT_DIR}/server"
CLIENT_DIR="${SCRIPT_DIR}/client"

# Configuration flags
DO_LINT=false
DO_PRETTIFY=false

# Process tracking
pids=()

# ------------------------------------------------------------------------------
# Help / Usage
# ------------------------------------------------------------------------------
show_help() {
  cat <<EOF
${BOLD}Usage:${NC} ./run.sh [OPTIONS]

${BOLD}Options:${NC}
  -l, --lint       Run linters (eslint) across server and client before starting
  -p, --prettify   Run formatters (prettier) across server and client before starting
  -h, --help       Show this help message and exit

${BOLD}Services Started:${NC}
  ${BLUE}[server]${NC} Express Backend API on http://localhost:3001
  ${GREEN}[client]${NC} Vite Frontend on http://localhost:3000
EOF
}

# ------------------------------------------------------------------------------
# Argument Parsing
# ------------------------------------------------------------------------------
parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -l|--lint)
        DO_LINT=true
        shift
        ;;
      -p|--prettify)
        DO_PRETTIFY=true
        shift
        ;;
      -h|--help)
        show_help
        exit 0
        ;;
      *)
        echo -e "${RED}Unknown option: $1${NC}" >&2
        show_help
        exit 1
        ;;
    esac
  done
}

# ------------------------------------------------------------------------------
# Cleanup / Graceful Shutdown
# ------------------------------------------------------------------------------
cleanup() {
  trap - SIGINT SIGTERM EXIT
  echo ""
  echo -e "${YELLOW}Stopping all services gracefully...${NC}"
  for pid in "${pids[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      kill -TERM "$pid" 2>/dev/null
    fi
  done
  wait 2>/dev/null
  echo -e "${GREEN}All services stopped.${NC}"
}

# ------------------------------------------------------------------------------
# Pre-run Tasks: Lint & Prettify
# ------------------------------------------------------------------------------
run_lint() {
  echo -e "${CYAN}Running lint checks...${NC}"
  for dir in "$SERVER_DIR" "$CLIENT_DIR"; do
    local name
    name=$(basename "$dir")
    if [ -f "$dir/package.json" ]; then
      if grep -q '"lint"' "$dir/package.json"; then
        echo -e "${BLUE}[${name}]${NC} Running npm run lint..."
        (cd "$dir" && npm run lint) || return 1
      else
        echo -e "${BLUE}[${name}]${NC} No 'lint' script in package.json (skipping)."
      fi
    fi
  done
  echo -e "${GREEN}Lint checks completed successfully.${NC}"
}

run_prettify() {
  echo -e "${CYAN}Running prettier format checks...${NC}"
  for dir in "$SERVER_DIR" "$CLIENT_DIR"; do
    local name
    name=$(basename "$dir")
    if [ -f "$dir/package.json" ]; then
      if grep -q '"format"' "$dir/package.json"; then
        echo -e "${BLUE}[${name}]${NC} Running npm run format..."
        (cd "$dir" && npm run format) || return 1
      elif npx --no-install prettier --version >/dev/null 2>&1; then
        echo -e "${BLUE}[${name}]${NC} Running npx prettier --write ...."
        (cd "$dir" && npx prettier --write .) || return 1
      else
        echo -e "${BLUE}[${name}]${NC} Prettier not found locally (skipping)."
      fi
    fi
  done
  echo -e "${GREEN}Prettify completed successfully.${NC}"
}

# ------------------------------------------------------------------------------
# Prefixed Process Runner
# ------------------------------------------------------------------------------
run_prefixed() {
  local label="$1"
  local color="$2"
  local workdir="$3"
  shift 3

  (
    cd "$workdir" || exit 1
    export FORCE_COLOR=1
    "$@" 2>&1 | while IFS= read -r line || [[ -n "$line" ]]; do
      printf "${color}[%s]${NC} %s\n" "$label" "$line"
    done
  ) &
  pids+=($!)
}

# ------------------------------------------------------------------------------
# Main
# ------------------------------------------------------------------------------
main() {
  parse_args "$@"

  # Validate directories
  if [[ ! -d "$SERVER_DIR" || ! -d "$CLIENT_DIR" ]]; then
    echo -e "${RED}Error: server or client directory not found.${NC}" >&2
    exit 1
  fi

  # Run pre-run passes if requested
  if [[ "$DO_PRETTIFY" == true ]]; then
    run_prettify || { echo -e "${RED}Prettify failed. Aborting.${NC}" >&2; exit 1; }
  fi

  if [[ "$DO_LINT" == true ]]; then
    run_lint || { echo -e "${RED}Lint failed. Aborting.${NC}" >&2; exit 1; }
  fi

  # Register trap handlers
  trap cleanup SIGINT SIGTERM EXIT

  echo -e "${BOLD}${CYAN}Starting Antigravity Conversations Services...${NC}"
  echo -e "Press ${YELLOW}Ctrl+C${NC} to stop all servers."
  echo ""

  # Start backend server
  run_prefixed "server" "$BLUE" "$SERVER_DIR" npm run dev

  # Start frontend client
  run_prefixed "client" "$GREEN" "$CLIENT_DIR" npm run dev

  # Wait for first process to exit; if any crashes, exit
  wait -n "${pids[@]}" 2>/dev/null
  local exit_code=$?

  if [[ $exit_code -ne 0 ]]; then
    echo -e "${RED}One or more services exited with error code ${exit_code}.${NC}"
  fi

  exit $exit_code
}

main "$@"
