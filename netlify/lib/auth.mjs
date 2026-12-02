import { createHmac, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const cookieName = "invitation_admin";
const sessionLifetime = 8 * 60 * 60;

export function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  }
  return secret;
}

export function passwordHashIsValid(value) {
  return typeof value === "string" && /^[a-f0-9]{64}:[a-f0-9]{128}$/i.test(value);
}

export async function verifyPassword(password, encodedHash) {
  if (!passwordHashIsValid(encodedHash)) {
    return false;
  }

  const [saltHex, hashHex] = encodedHash.split(":");
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length, {
    N: 16_384,
    r: 8,
    p: 1,
    maxmem: 32 * 1024 * 1024,
  });
  return timingSafeEqual(expected, actual);
}

function signature(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function cookieValue(request) {
  const cookies = request.headers.get("cookie") || "";
  const entry = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`));
  return entry ? entry.slice(cookieName.length + 1) : "";
}

export function setSessionCookie(username) {
  const secret = getSessionSecret();
  const payload = Buffer.from(JSON.stringify({
    sub: username,
    exp: Math.floor(Date.now() / 1000) + sessionLifetime,
  })).toString("base64url");
  const value = `${payload}.${signature(payload, secret)}`;
  return `${cookieName}=${value}; Path=/; Max-Age=${sessionLifetime}; HttpOnly; Secure; SameSite=Strict`;
}

export function clearSessionCookie() {
  return `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

export function hasValidSession(request) {
  const secret = getSessionSecret();
  const [payload, suppliedSignature, extra] = cookieValue(request).split(".");
  if (!payload || !suppliedSignature || extra) {
    return false;
  }

  const expectedSignature = Buffer.from(signature(payload, secret));
  const actualSignature = Buffer.from(suppliedSignature);
  if (
    expectedSignature.length !== actualSignature.length ||
    !timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return false;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.sub === process.env.ADMIN_USERNAME &&
      Number.isInteger(session.exp) &&
      session.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function hasSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}
