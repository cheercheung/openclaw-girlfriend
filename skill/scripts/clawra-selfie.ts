/**
 * EvoLink Seedream 4.5 (Reference Edit) to OpenClaw Integration
 *
 * Edits a fixed reference image using EvoLink's Seedream 4.5 API
 * and sends them to messaging channels via OpenClaw.
 *
 * Usage:
 *   npx ts-node skill/scripts/clawra-selfie.ts "<prompt>" "<channel>" ["<caption>"] ["<size>"]
 *
 * Environment variables:
 *   EVOLINK_API_KEY - Your EvoLink API key (Bearer token)
 *   EVOLINK_BASE_URL - EvoLink API base URL (default: https://api.evolink.ai)
 *   EVOLINK_MODEL - Model name (default: doubao-seedream-4.5)
 *   EVOLINK_SIZE - Default size (default: 2304x4096)
 *   CLAWRA_REFERENCE_IMAGE_URL - Reference image URL override (optional)
 *   OPENCLAW_GATEWAY_URL - OpenClaw gateway URL (default: http://localhost:18789)
 *   OPENCLAW_GATEWAY_TOKEN - Gateway auth token (optional)
 */

import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// Types
interface SeedreamEditInput {
  prompt: string;
  n?: number;
  size?: string;
  referenceImageUrl?: string;
}

interface SeedreamEditResponse {
  taskId: string;
  imageUrls: string[];
}

interface OpenClawMessage {
  action: "send";
  channel: string;
  message: string;
  media?: string;
}

interface GenerateAndSendOptions {
  prompt: string;
  channel: string;
  caption?: string;
  size?: string;
  referenceImageUrl?: string;
  useClaudeCodeCLI?: boolean;
}

interface Result {
  success: boolean;
  imageUrl: string;
  channel: string;
  prompt: string;
  taskId: string;
}

const DEFAULT_EVOLINK_BASE_URL = "https://api.evolink.ai";
const DEFAULT_EVOLINK_MODEL = "doubao-seedream-4.5";
const DEFAULT_EVOLINK_SIZE = "2304x4096";
const DEFAULT_REFERENCE_IMAGE_URL =
  "https://cdn.jsdelivr.net/gh/SumeLabs/clawra@main/assets/clawra.png";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`[ERROR] ${name} environment variable not set`);
  }
  return value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTaskId(payload: any): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  return (
    payload.task_id ||
    payload.taskId ||
    payload.id ||
    payload.data?.task_id ||
    payload.data?.taskId ||
    payload.data?.id ||
    null
  );
}

function extractStatus(payload: any): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  return payload.status || payload.data?.status || null;
}

function extractProgress(payload: any): number | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const progress = payload.progress ?? payload.data?.progress;
  return typeof progress === "number" ? progress : null;
}

function extractImageUrls(payload: any): string[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const candidates =
    payload.results ||
    payload.data?.results ||
    payload.images ||
    payload.data?.images ||
    payload.output ||
    payload.data?.output ||
    null;

  if (Array.isArray(candidates)) {
    const urls: string[] = [];
    for (const item of candidates) {
      if (typeof item === "string") {
        urls.push(item);
      } else if (item && typeof item === "object" && typeof item.url === "string") {
        urls.push(item.url);
      }
    }
    return urls;
  }

  return [];
}

/**
 * Edit reference image using EvoLink Seedream 4.5 (async task API)
 */
async function generateImage(input: SeedreamEditInput): Promise<SeedreamEditResponse> {
  const apiKey = requireEnv("EVOLINK_API_KEY");
  const baseUrl = process.env.EVOLINK_BASE_URL || DEFAULT_EVOLINK_BASE_URL;
  const model = process.env.EVOLINK_MODEL || DEFAULT_EVOLINK_MODEL;
  const size = input.size || process.env.EVOLINK_SIZE || DEFAULT_EVOLINK_SIZE;
  const referenceImageUrl =
    input.referenceImageUrl ||
    process.env.CLAWRA_REFERENCE_IMAGE_URL ||
    DEFAULT_REFERENCE_IMAGE_URL;

  const createResponse = await fetch(`${baseUrl}/v1/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt: input.prompt,
      n: input.n ?? 1,
      size,
      image_urls: [referenceImageUrl],
    }),
  });

  if (!createResponse.ok) {
    const errorText = await createResponse.text();
    throw new Error(`[ERROR] EvoLink create-task failed: ${errorText}`);
  }

  const createPayload = await createResponse.json();
  const taskId = extractTaskId(createPayload);
  if (!taskId) {
    throw new Error(
      `[ERROR] EvoLink create-task response missing task id: ${JSON.stringify(
        createPayload
      )}`
    );
  }

  const timeoutMs = 120_000;
  const start = Date.now();
  let pollIntervalMs = 1000;

  while (true) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`[ERROR] EvoLink task timeout after ${timeoutMs}ms: ${taskId}`);
    }

    const taskResponse = await fetch(`${baseUrl}/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!taskResponse.ok) {
      const errorText = await taskResponse.text();
      throw new Error(`[ERROR] EvoLink task poll failed: ${errorText}`);
    }

    const taskPayload = await taskResponse.json();
    const status = extractStatus(taskPayload);
    const progress = extractProgress(taskPayload);

    if (status) {
      if (typeof progress === "number") {
        console.log(`[INFO] EvoLink task ${taskId} status=${status} progress=${progress}`);
      } else {
        console.log(`[INFO] EvoLink task ${taskId} status=${status}`);
      }
    }

    const normalized = (status || "").toLowerCase();
    if (["completed", "succeeded", "success", "done"].includes(normalized)) {
      const imageUrls = extractImageUrls(taskPayload);
      if (imageUrls.length === 0) {
        throw new Error(
          `[ERROR] EvoLink task completed but no image URLs found: ${JSON.stringify(
            taskPayload
          )}`
        );
      }
      return { taskId, imageUrls };
    }

    if (["failed", "error", "canceled", "cancelled"].includes(normalized)) {
      throw new Error(
        `[ERROR] EvoLink task failed: ${taskId} payload=${JSON.stringify(taskPayload)}`
      );
    }

    await sleep(pollIntervalMs);
    pollIntervalMs = Math.min(5000, Math.floor(pollIntervalMs * 1.3));
  }
}

/**
 * Send image via OpenClaw
 */
async function sendViaOpenClaw(
  message: OpenClawMessage,
  useCLI: boolean = true
): Promise<void> {
  if (useCLI) {
    // Use OpenClaw CLI
    const cmd = `openclaw message send --action send --channel "${message.channel}" --message "${message.message}" --media "${message.media}"`;
    await execAsync(cmd);
    return;
  }

  // Direct API call
  const gatewayUrl =
    process.env.OPENCLAW_GATEWAY_URL || "http://localhost:18789";
  const gatewayToken = process.env.OPENCLAW_GATEWAY_TOKEN;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (gatewayToken) {
    headers["Authorization"] = `Bearer ${gatewayToken}`;
  }

  const response = await fetch(`${gatewayUrl}/message`, {
    method: "POST",
    headers,
    body: JSON.stringify(message),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenClaw send failed: ${error}`);
  }
}

/**
 * Main function: Generate image and send to channel
 */
async function generateAndSend(options: GenerateAndSendOptions): Promise<Result> {
  const {
    prompt,
    channel,
    caption = "Generated with Seedream 4.5",
    size = process.env.EVOLINK_SIZE || DEFAULT_EVOLINK_SIZE,
    referenceImageUrl,
    useClaudeCodeCLI = true,
  } = options;

  console.log(`[INFO] Editing reference image with Seedream 4.5...`);
  console.log(`[INFO] Prompt: ${prompt}`);
  console.log(`[INFO] Size: ${size}`);

  // Edit image
  const imageResult = await generateImage({
    prompt,
    n: 1,
    size,
    referenceImageUrl,
  });

  const imageUrl = imageResult.imageUrls[0];
  console.log(`[INFO] Image generated: ${imageUrl}`);
  console.log(`[INFO] Task ID: ${imageResult.taskId}`);

  // Send via OpenClaw
  console.log(`[INFO] Sending to channel: ${channel}`);

  await sendViaOpenClaw(
    {
      action: "send",
      channel,
      message: caption,
      media: imageUrl,
    },
    useClaudeCodeCLI
  );

  console.log(`[INFO] Done! Image sent to ${channel}`);

  return {
    success: true,
    imageUrl,
    channel,
    prompt,
    taskId: imageResult.taskId,
  };
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.log(`
Usage: npx ts-node skill/scripts/clawra-selfie.ts <prompt> <channel> [caption] [size]

Arguments:
  prompt        - Edit instruction (required)
  channel       - Target channel (required) e.g., #general, @user
  caption       - Message caption (default: 'Generated with Seedream 4.5')
  size          - Output size (default: 2304x4096) e.g., 2304x4096

Environment:
  EVOLINK_API_KEY - Your EvoLink API key (required)

Example:
  EVOLINK_API_KEY=your_key npx ts-node skill/scripts/clawra-selfie.ts "wearing a cowboy hat, mirror selfie" "#art" "Check this out!" "2304x4096"
`);
    process.exit(1);
  }

  const [prompt, channel, caption, size] = args;

  try {
    const result = await generateAndSend({
      prompt,
      channel,
      caption,
      size,
    });

    console.log("\n--- Result ---");
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(`[ERROR] ${(error as Error).message}`);
    process.exit(1);
  }
}

// Export for module use
export {
  generateImage,
  sendViaOpenClaw,
  generateAndSend,
  SeedreamEditInput,
  SeedreamEditResponse,
  OpenClawMessage,
  GenerateAndSendOptions,
  Result,
};

// Run if executed directly
if (require.main === module) {
  main();
}
