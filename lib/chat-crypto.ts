"use client";

const STORAGE_KEY = "postrr.e2ee.rsa.v1";
const registeredKeys = new Map<string, Promise<void>>();
type KeyBundle = { publicKey: string; privateKey: string };
export type EncryptedBody = { v: 1; iv: string; ciphertext: string; keys: Record<string, string>; clientId?: string };

function b64(bytes: ArrayBuffer | Uint8Array) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function unb64(value: string) { return Uint8Array.from(atob(value), (c) => c.charCodeAt(0)); }

async function getKeys(): Promise<KeyBundle> {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) return JSON.parse(stored) as KeyBundle;
  const pair = await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const keys = {
    publicKey: b64(await crypto.subtle.exportKey("spki", pair.publicKey)),
    privateKey: b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  return keys;
}
export function ensureChatKey(userId: string) {
  const existing = registeredKeys.get(userId);
  if (existing) return existing;
  const registration = (async () => {
    const keys = await getKeys();
    const marker = `postrr.e2ee.registered.${userId}`;
    if (localStorage.getItem(marker) === keys.publicKey) return;
    const res = await fetch("/api/me/encryption-key", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicKey: keys.publicKey }) });
    if (!res.ok) throw new Error("Could not register your chat encryption key");
    localStorage.setItem(marker, keys.publicKey);
  })();
  registeredKeys.set(userId, registration);
  void registration.catch(() => registeredKeys.delete(userId));
  return registration;
}
export async function encryptForMembers(plaintext: string, members: { id: string; encryptionPublicKey: string | null }[], selfId: string, clientId?: string): Promise<string> {
  const self = await getKeys();
  const recipients = [...members, { id: selfId, encryptionPublicKey: self.publicKey }];
  if (recipients.some((member) => !member.encryptionPublicKey)) throw new Error("A conversation member's encryption key is not registered yet.");
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(plaintext));
  const raw = await crypto.subtle.exportKey("raw", aes);
  const keys: Record<string, string> = {};
  for (const member of recipients) {
    const pub = await crypto.subtle.importKey("spki", unb64(member.encryptionPublicKey!), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
    keys[member.id] = b64(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, raw));
  }
  return JSON.stringify({ v: 1, iv: b64(iv), ciphertext: b64(ciphertext), keys, clientId } satisfies EncryptedBody);
}
export function encryptedClientId(body: string) {
  try { return (JSON.parse(body) as EncryptedBody).clientId ?? null; } catch { return null; }
}
export async function decryptForSelf(body: string, selfId: string) {
  try {
    const payload = JSON.parse(body) as EncryptedBody;
    if (payload.v !== 1 || !payload.keys[selfId]) return "Encrypted message unavailable on this device";
    const keys = await getKeys();
    const privateKey = await crypto.subtle.importKey("pkcs8", unb64(keys.privateKey), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, privateKey, unb64(payload.keys[selfId]));
    const aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(payload.iv) }, aes, unb64(payload.ciphertext));
    return new TextDecoder().decode(clear);
  } catch { return "Encrypted message unavailable on this device"; }
}
