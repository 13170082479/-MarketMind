import { rm } from "node:fs/promises";
import { join } from "node:path";

const targets = [join(process.cwd(), ".next"), join(process.cwd(), "tsconfig.tsbuildinfo")];

for (const target of targets) {
  await rm(target, { recursive: true, force: true });
}

console.log("Cleaned web dev cache.");
