import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const FETCH_TIMEOUT_MS = 8_000;

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  ) {
    return true;
  }
  if (normalized.startsWith("::ffff:")) {
    const v4 = normalized.slice("::ffff:".length);
    if (isIP(v4) === 4) return isPrivateIPv4(v4);
  }
  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isPrivateIPv4(ip);
  if (family === 6) return isPrivateIPv6(ip);
  return true;
}

export async function assertSafeExternalWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid agent endpoint URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("External agent endpoints must use HTTPS");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Credentials in agent endpoint URLs are forbidden");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Loopback and internal hostnames are blocked");
  }

  if (isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error("Private, loopback, and link-local IP addresses are blocked");
    }
    return parsed;
  }

  const records = await lookup(hostname, { all: true, verbatim: true });
  if (records.length === 0) {
    throw new Error("Unable to resolve agent endpoint hostname");
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error("Agent endpoint resolved to a restricted network range");
    }
  }

  return parsed;
}

export async function invokeExternalAgentSafe(
  endpointUrl: string,
  payload: Record<string, unknown>
): Promise<{ output: string; latencyMs: number }> {
  const safeUrl = await assertSafeExternalWebhookUrl(endpointUrl);
  const started = performance.now();

  const response = await fetch(safeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "AgentMart-Concierge/1.0",
    },
    body: JSON.stringify(payload),
    // Block HTTP redirects so a public host cannot redirect to 127.0.0.1 or 169.254.169.254
    redirect: "error",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`External agent returned HTTP ${response.status}`);
  }

  const text = await response.text();
  if (text.length > 65_536) {
    throw new Error("Agent response exceeded 64KB safety limit");
  }

  let output = text;
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    if (typeof json.output === "string") output = json.output;
    else if (typeof json.result === "string") output = json.result;
  } catch {
    // Plain-text response accepted within size limit
  }

  return {
    output,
    latencyMs: Math.round(performance.now() - started),
  };
}
