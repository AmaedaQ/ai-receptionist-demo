// Generate an OWNER_PASSWORD_HASH for .env.local / Vercel env vars.
// Usage: node scripts/hash-password.mjs
// Enter the owner password when prompted; the printed hash goes into
// OWNER_PASSWORD_HASH. Never commit the password or the hash to the repo
// (the hash is a credential — keep it in env vars only).
import { createInterface } from "node:readline";
import { randomBytes, scryptSync } from "node:crypto";

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question("Owner password: ", (password) => {
  if (!password || password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  console.log("\nSet this env var (do NOT commit it):");
  console.log(`OWNER_PASSWORD_HASH=scrypt$${salt}$${hash}`);
  rl.close();
});
