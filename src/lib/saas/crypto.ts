// ============================================================
// WooJuris SaaS — Criptografia de Credenciais & HMAC Seguro
//
// Usa AES-256-GCM com leitura preguiçosa de `ENCRYPTION_KEY`
// para não quebrar o build/SSR quando a variável ainda não está
// provisionada. Nunca imprime valores crus em logs ou respostas.
// ============================================================

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const GCM_IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function resolveKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY ?? "";
  if (/^[\da-f]{64}$/i.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  throw new Error(
    "ENCRYPTION_KEY ausente ou inválida (esperado 64 caracteres hex / 32 bytes).",
  );
}

export function encryptCredentials(
  payload: Record<string, unknown>,
  contextAad = "saas-payment",
): string {
  const key = resolveKey();
  const iv = randomBytes(GCM_IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(contextAad, "utf8"));
  const serialized = JSON.stringify(payload);
  let encrypted = cipher.update(serialized, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${encrypted}:${tag.toString("hex")}`;
}

export function decryptCredentials(
  ciphertext: string,
  contextAad = "saas-payment",
): Record<string, unknown> {
  const key = resolveKey();
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Formato de credencial criptografada inválido.");
  }
  const [ivHex, dataHex, tagHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  if (iv.length !== GCM_IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Parâmetros GCM inválidos.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(contextAad, "utf8"));
  decipher.setAuthTag(authTag);
  let plain = decipher.update(dataHex, "hex", "utf8");
  plain += decipher.final("utf8");
  const parsed = JSON.parse(plain);
  return parsed && typeof parsed === "object"
    ? (parsed as Record<string, unknown>)
    : {};
}

export function maskSecretValue(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (text.length <= 8) return "••••••••";
  return `${text.slice(0, 4)}••••${text.slice(-4)}`;
}

export function maskCredentialsMap(
  credentials: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(credentials)) {
    out[k] = maskSecretValue(v);
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function signHmacSha256(rawPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(rawPayload, "utf8").digest("hex");
}

export function verifyHmacSha256(
  rawPayload: string,
  signature: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!signature || !secret) return false;
  const cleaned = signature.trim().replace(/^sha256=/i, "");
  const expected = signHmacSha256(rawPayload, secret);
  return constantTimeEqual(cleaned.toLowerCase(), expected.toLowerCase());
}
