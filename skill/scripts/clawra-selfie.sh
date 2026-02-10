#!/bin/bash
# clawra-selfie.sh
# Edit a reference image with EvoLink Seedream 4.5 and send it via OpenClaw
#
# Usage: ./skill/scripts/clawra-selfie.sh "<prompt>" "<channel>" ["<caption>"] ["<size>"]
#
# Environment variables required:
#   EVOLINK_API_KEY - Your EvoLink API key (Bearer token)
# Optional:
#   EVOLINK_BASE_URL - default: https://api.evolink.ai
#   EVOLINK_MODEL - default: doubao-seedream-4.5
#   EVOLINK_SIZE - default: 2304x4096
#   CLAWRA_REFERENCE_IMAGE_URL - default: https://cdn.jsdelivr.net/gh/SumeLabs/clawra@main/assets/clawra.png
#
# Example:
#   EVOLINK_API_KEY=your_key ./skill/scripts/clawra-selfie.sh "wearing a santa hat, mirror selfie" "#art" "Check this out!" "2304x4096"

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check required environment variables
if [ -z "${EVOLINK_API_KEY:-}" ]; then
    log_error "EVOLINK_API_KEY environment variable not set"
    exit 1
fi

# Check for jq
if ! command -v jq &> /dev/null; then
    log_error "jq is required but not installed"
    echo "Install with: brew install jq (macOS) or apt install jq (Linux)"
    exit 1
fi

# Check for openclaw
if ! command -v openclaw &> /dev/null; then
    log_warn "openclaw CLI not found - will attempt direct API call"
    USE_CLI=false
else
    USE_CLI=true
fi

# Parse arguments
PROMPT="${1:-}"
CHANNEL="${2:-}"
CAPTION="${3:-Generated with Seedream 4.5}"
SIZE="${4:-${EVOLINK_SIZE:-2304x4096}}"

if [ -z "$PROMPT" ] || [ -z "$CHANNEL" ]; then
    echo "Usage: $0 <prompt> <channel> [caption] [size]"
    echo ""
    echo "Arguments:"
    echo "  prompt        - Edit instruction (required)"
    echo "  channel       - Target channel (required) e.g., #general, @user"
    echo "  caption       - Message caption (default: 'Generated with Seedream 4.5')"
    echo "  size          - Output size (default: 2304x4096) e.g., 2304x4096"
    echo ""
    echo "Example:"
    echo "  $0 \"wearing a cowboy hat, mirror selfie\" \"#art-gallery\" \"AI Selfie!\" \"2304x4096\""
    exit 1
fi

EVOLINK_BASE_URL="${EVOLINK_BASE_URL:-https://api.evolink.ai}"
EVOLINK_MODEL="${EVOLINK_MODEL:-doubao-seedream-4.5}"
REFERENCE_IMAGE_URL="${CLAWRA_REFERENCE_IMAGE_URL:-https://cdn.jsdelivr.net/gh/SumeLabs/clawra@main/assets/clawra.png}"

log_info "Editing reference image with Seedream 4.5..."
log_info "Prompt: $PROMPT"
log_info "Size: $SIZE"

# Create task
CREATE_PAYLOAD=$(jq -n \
  --arg model "$EVOLINK_MODEL" \
  --arg prompt "$PROMPT" \
  --arg size "$SIZE" \
  --arg ref "$REFERENCE_IMAGE_URL" \
  '{model: $model, prompt: $prompt, n: 1, size: $size, image_urls: [$ref]}')

CREATE_RESPONSE=$(curl -s -X POST "$EVOLINK_BASE_URL/v1/images/generations" \
    -H "Authorization: Bearer $EVOLINK_API_KEY" \
    -H "Content-Type: application/json" \
    -d "$CREATE_PAYLOAD")

TASK_ID=$(echo "$CREATE_RESPONSE" | jq -r '.task_id // .data.task_id // .id // empty')
if [ -z "$TASK_ID" ]; then
    log_error "Failed to create EvoLink task (missing task id)"
    echo "Response: $CREATE_RESPONSE"
    exit 1
fi

log_info "Task created: $TASK_ID"

# Poll task
START_TS=$(date +%s)
TIMEOUT_SEC=180
SLEEP_SEC=1

while true; do
    NOW_TS=$(date +%s)
    ELAPSED=$((NOW_TS - START_TS))
    if [ "$ELAPSED" -ge "$TIMEOUT_SEC" ]; then
        log_error "Timed out waiting for task to complete: $TASK_ID"
        exit 1
    fi

    TASK_RESPONSE=$(curl -s -X GET "$EVOLINK_BASE_URL/v1/tasks/$TASK_ID" \
        -H "Authorization: Bearer $EVOLINK_API_KEY" \
        -H "Content-Type: application/json")

    STATUS=$(echo "$TASK_RESPONSE" | jq -r '.status // .data.status // empty' | tr '[:upper:]' '[:lower:]')
    PROGRESS=$(echo "$TASK_RESPONSE" | jq -r '.progress // .data.progress // empty')

    if [ -n "$STATUS" ]; then
        if [ -n "$PROGRESS" ] && [ "$PROGRESS" != "null" ]; then
            log_info "Task status: $STATUS (progress: $PROGRESS)"
        else
            log_info "Task status: $STATUS"
        fi
    fi

    if [ "$STATUS" = "completed" ] || [ "$STATUS" = "succeeded" ] || [ "$STATUS" = "success" ] || [ "$STATUS" = "done" ]; then
        IMAGE_URL=$(echo "$TASK_RESPONSE" | jq -r '.results[0] // .data.results[0] // .images[0].url // .data.images[0].url // empty')
        if [ -z "$IMAGE_URL" ]; then
            log_error "Task completed but no image URL found"
            echo "Response: $TASK_RESPONSE"
            exit 1
        fi
        break
    fi

    if [ "$STATUS" = "failed" ] || [ "$STATUS" = "error" ] || [ "$STATUS" = "canceled" ] || [ "$STATUS" = "cancelled" ]; then
        log_error "Task failed: $TASK_ID"
        echo "Response: $TASK_RESPONSE"
        exit 1
    fi

    sleep "$SLEEP_SEC"
    if [ "$SLEEP_SEC" -lt 5 ]; then
        SLEEP_SEC=$((SLEEP_SEC + 1))
    fi
done

log_info "Image generated successfully!"
log_info "URL: $IMAGE_URL"

# Send via OpenClaw
log_info "Sending to channel: $CHANNEL"

if [ "$USE_CLI" = true ]; then
    # Use OpenClaw CLI
    openclaw message send \
        --action send \
        --channel "$CHANNEL" \
        --message "$CAPTION" \
        --media "$IMAGE_URL"
else
    # Direct API call to local gateway
    GATEWAY_URL="${OPENCLAW_GATEWAY_URL:-http://localhost:18789}"
    GATEWAY_TOKEN="${OPENCLAW_GATEWAY_TOKEN:-}"

    HEADERS="-H \"Content-Type: application/json\""
    if [ -n "$GATEWAY_TOKEN" ]; then
        HEADERS="$HEADERS -H \"Authorization: Bearer $GATEWAY_TOKEN\""
    fi

    curl -s -X POST "$GATEWAY_URL/message" \
        -H "Content-Type: application/json" \
        ${GATEWAY_TOKEN:+-H "Authorization: Bearer $GATEWAY_TOKEN"} \
        -d "{
            \"action\": \"send\",
            \"channel\": \"$CHANNEL\",
            \"message\": \"$CAPTION\",
            \"media\": \"$IMAGE_URL\"
        }"
fi

log_info "Done! Image sent to $CHANNEL"

# Output JSON for programmatic use
echo ""
echo "--- Result ---"
jq -n \
    --arg url "$IMAGE_URL" \
    --arg channel "$CHANNEL" \
    --arg prompt "$PROMPT" \
    '{
        success: true,
        image_url: $url,
        channel: $channel,
        prompt: $prompt
    }'
