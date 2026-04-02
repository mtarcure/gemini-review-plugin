#!/usr/bin/env node
/**
 * stop-review-gate.mjs — Stop hook that runs a Gemini review before allowing session to end.
 *
 * Reads stdin for hook input, checks if review gate is enabled,
 * runs a targeted review on recent changes, blocks if issues found.
 *
 * Enable/disable via GEMINI_REVIEW_GATE=1|0 env var.
 */

import { execSync } from "node:child_process";
import { resolve } from "node:path";

async function main() {
  // Check if gate is enabled
  if (process.env.GEMINI_REVIEW_GATE !== "1") {
    // Gate disabled — allow stop
    console.log(JSON.stringify({ decision: "allow" }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.log(JSON.stringify({ decision: "allow", reason: "No GEMINI_API_KEY set" }));
    return;
  }

  // Check if there are any changes to review
  try {
    const status = execSync("git status --short", { encoding: "utf-8" }).trim();
    const staged = execSync("git diff --cached --shortstat", { encoding: "utf-8" }).trim();
    if (!status && !staged) {
      console.log(JSON.stringify({ decision: "allow", reason: "No changes to review" }));
      return;
    }
  } catch {
    console.log(JSON.stringify({ decision: "allow", reason: "Not in a git repo" }));
    return;
  }

  // Run the review
  try {
    const scriptPath = resolve(import.meta.dirname, "gemini-review.mjs");
    const output = execSync(`node "${scriptPath}" --mode review --scope working-tree`, {
      encoding: "utf-8",
      env: { ...process.env },
      timeout: 120_000,
    });

    const result = JSON.parse(output);

    if (result.verdict === "approve" || !result.findings?.length) {
      console.log(JSON.stringify({ decision: "allow", reason: "Gemini review passed" }));
    } else {
      const criticalCount = result.findings.filter(
        (f) => f.severity === "critical" || f.severity === "high"
      ).length;

      if (criticalCount > 0) {
        // Block — there are critical/high findings
        const summary = result.findings
          .filter((f) => f.severity === "critical" || f.severity === "high")
          .map((f) => `[${f.severity}] ${f.file}: ${f.title}`)
          .join("\n");

        console.log(
          JSON.stringify({
            decision: "block",
            reason: `Gemini found ${criticalCount} critical/high issue(s):\n${summary}\n\nAddress these before shipping. Run /gemini:review for full details.`,
          })
        );
      } else {
        // Allow but warn
        console.log(
          JSON.stringify({
            decision: "allow",
            reason: `Gemini review: ${result.findings.length} minor finding(s). Run /gemini:review for details.`,
          })
        );
      }
    }
  } catch (e) {
    // Don't block on review failures
    console.log(JSON.stringify({ decision: "allow", reason: `Review error: ${e.message}` }));
  }
}

main();
