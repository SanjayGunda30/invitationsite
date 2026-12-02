import assert from "node:assert/strict";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import test from "node:test";
import { readFile } from "node:fs/promises";
import adminAuth from "../netlify/functions/admin-auth.mjs";
import adminData, { validateInvitation } from "../netlify/functions/admin-data.mjs";
import { hasValidSession, setSessionCookie } from "../netlify/lib/auth.mjs";

const scrypt = promisify(scryptCallback);
const password = "test-only-password-that-is-long-enough";
const username = "test-admin";
const sessionSecret = "a".repeat(64);
const currentData = JSON.parse(await readFile(new URL("../public/data/invitation.json", import.meta.url), "utf8"));
const salt = randomBytes(32);
const hash = await scrypt(password, salt, 64, {
  N: 16_384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
});

process.env.ADMIN_USERNAME = username;
process.env.ADMIN_PASSWORD_HASH = `${salt.toString("hex")}:${hash.toString("hex")}`;
process.env.SESSION_SECRET = sessionSecret;
process.env.GITHUB_TOKEN = "test-token";

test("admin login rejects invalid credentials and issues a protected session", async () => {
  const invalid = await adminAuth(new Request("https://invite.test/.netlify/functions/admin-auth", {
    method: "POST",
    headers: { origin: "https://invite.test", "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username, password: "wrong-password" }),
  }));
  assert.equal(invalid.status, 401);

  const response = await adminAuth(new Request("https://invite.test/.netlify/functions/admin-auth", {
    method: "POST",
    headers: { origin: "https://invite.test", "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username, password }),
  }));
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);

  const sessionRequest = new Request("https://invite.test/.netlify/functions/admin-data", {
    headers: { cookie: cookie.split(";")[0] },
  });
  assert.equal(hasValidSession(sessionRequest), true);
});

test("admin login rejects cross-origin requests", async () => {
  const response = await adminAuth(new Request("https://invite.test/.netlify/functions/admin-auth", {
    method: "POST",
    headers: { origin: "https://attacker.test", "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username, password }),
  }));
  assert.equal(response.status, 403);
});

test("invitation validation rejects invalid dates, email addresses, and event counts", () => {
  assert.deepEqual(validateInvitation(currentData).errors, undefined);
  assert.match(
    validateInvitation({ ...currentData, date: "2027-02-31" }).errors.join(" "),
    /real calendar date/,
  );
  assert.match(
    validateInvitation({ ...currentData, rsvpEmail: "not-an-email" }).errors.join(" "),
    /valid email/,
  );
  assert.match(
    validateInvitation({ ...currentData, events: Array(6).fill(currentData.events[0]) }).errors.join(" "),
    /between 1 and 5/,
  );
});

test("only an authenticated same-origin editor can commit invitation data", async () => {
  const cookie = setSessionCookie(username).split(";")[0];
  const updatedData = { ...currentData, brideName: "Asha" };
  const originalFetch = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (options.method === "PUT") {
      const body = JSON.parse(options.body);
      assert.equal(body.sha, "old-file-sha");
      assert.deepEqual(JSON.parse(Buffer.from(body.content, "base64").toString("utf8")), updatedData);
      return new Response(JSON.stringify({
        commit: { html_url: "https://github.com/SanjayGunda30/invitationsite/commit/test" },
      }), { status: 200 });
    }

    return new Response(JSON.stringify({
      sha: "old-file-sha",
      content: Buffer.from(JSON.stringify(currentData)).toString("base64"),
    }), { status: 200 });
  };

  try {
    const response = await adminData(new Request("https://invite.test/.netlify/functions/admin-data", {
      method: "PUT",
      headers: {
        origin: "https://invite.test",
        cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify(updatedData),
    }));

    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].options.headers.Authorization, "Bearer test-token");
    const result = await response.json();
    assert.equal(result.saved, true);
    assert.equal(result.commitUrl, "https://github.com/SanjayGunda30/invitationsite/commit/test");
    assert.equal(JSON.stringify(result).includes("test-token"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unauthenticated requests cannot read or write invitation data", async () => {
  const response = await adminData(new Request("https://invite.test/.netlify/functions/admin-data"));
  assert.equal(response.status, 401);
});
