import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

function readMaskedSecret(prompt) {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    throw new Error("Run this command in an interactive terminal so the password is not echoed.");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    process.stdout.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.resume();

    const finish = (error) => {
      process.stdin.off("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    };

    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 3) {
          finish(new Error("Password setup cancelled."));
          return;
        }
        if (byte === 13 || byte === 10) {
          finish();
          return;
        }
        if (byte === 8 || byte === 127) {
          value = value.slice(0, -1);
          continue;
        }
        if (byte >= 32 && byte <= 126) {
          value += String.fromCharCode(byte);
        }
      }
    };

    process.stdin.on("data", onData);
  });
}

try {
  const password = await readMaskedSecret("Admin password (20+ characters): ");
  const confirmation = await readMaskedSecret("Confirm password: ");
  if (password.length < 20) {
    throw new Error("Use a password with at least 20 characters.");
  }
  if (password !== confirmation) {
    throw new Error("The passwords did not match.");
  }

  const salt = randomBytes(32);
  const hash = await scrypt(password, salt, 64, {
    N: 16_384,
    r: 8,
    p: 1,
    maxmem: 32 * 1024 * 1024,
  });
  console.log(`Set ADMIN_PASSWORD_HASH to:\n${salt.toString("hex")}:${hash.toString("hex")}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
