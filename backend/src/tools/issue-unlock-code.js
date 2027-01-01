#!/usr/bin/env node
import { config } from "../config.js";
import { generateUnlockCode } from "../lib/crypto.js";

const ref = String(process.argv[2] || "").trim().toUpperCase();
if (!ref) {
  console.error("Usage: npm.cmd run sorting:code -- <PAYMENT_REF>");
  process.exit(1);
}
console.log(generateUnlockCode(config.sorting.secret, ref));
