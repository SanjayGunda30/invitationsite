import { timingSafeEqual } from "node:crypto";
import {
  clearSessionCookie,
  hasSameOrigin,
  hasValidSession,
  jsonResponse,
  passwordHashIsValid,
  setSessionCookie,
  verifyPassword,
} from "../lib/auth.mjs";

function validUsername(supplied, expected) {
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes);
}

function configurationError() {
  if (!process.env.ADMIN_USERNAME) {
    return "ADMIN_USERNAME is not configured.";
  }
  if (!passwordHashIsValid(process.env.ADMIN_PASSWORD_HASH)) {
    return "ADMIN_PASSWORD_HASH is missing or invalid.";
  }
  if (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET) < 32) {
    return "SESSION_SECRET must contain at least 32 bytes.";
  }
  return "";
}

export default async (request) => {
  if (request.method === "GET") {
    const error = configurationError();
    if (error) {
      return jsonResponse({ error }, 503);
    }
    return jsonResponse({ authenticated: hasValidSession(request) });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, { Allow: "GET, POST" });
  }
  if (!hasSameOrigin(request)) {
    return jsonResponse({ error: "Request origin was not accepted." }, 403);
  }

  const rawBody = await request.text();
  if (rawBody.length > 4_096) {
    return jsonResponse({ error: "Request body is too large." }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  if (body?.action === "logout") {
    return jsonResponse(
      { authenticated: false },
      200,
      { "Set-Cookie": clearSessionCookie() },
    );
  }
  if (body?.action !== "login") {
    return jsonResponse({ error: "Unknown authentication action." }, 400);
  }

  const error = configurationError();
  if (error) {
    return jsonResponse({ error }, 503);
  }
  if (
    typeof body.username !== "string" ||
    typeof body.password !== "string" ||
    body.username.length > 128 ||
    body.password.length > 1024
  ) {
    return jsonResponse({ error: "Enter a valid username and password." }, 400);
  }

  const usernameMatches = validUsername(body.username, process.env.ADMIN_USERNAME);
  const passwordMatches = await verifyPassword(body.password, process.env.ADMIN_PASSWORD_HASH);
  if (!usernameMatches || !passwordMatches) {
    return jsonResponse({ error: "Username or password is incorrect." }, 401);
  }

  return jsonResponse(
    { authenticated: true },
    200,
    { "Set-Cookie": setSessionCookie(process.env.ADMIN_USERNAME) },
  );
};
