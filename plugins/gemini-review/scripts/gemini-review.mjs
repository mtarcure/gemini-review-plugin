#!/usr/bin/env node
/**
 * gemini-review.mjs — Calls Gemini 3.1 Pro API for code review.
 *
 * Usage:
 *   node gemini-review.mjs --mode review|adversarial [--base <ref>] [--scope auto|working-tree|branch]
 *
 * Reads git diff, sends to Gemini, returns structured review JSON.
 * API key from GEMINI_API_KEY env var.
 */

import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const GEMINI_MODEL = "gemini-3.1-pro-preview";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_DIFF_CHARS = 120_000; // ~30k tokens for Gemini

function parseArgs(argv) {
  const args = { mode: "review", base: null, scope: "auto" };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--mode" && argv[i + 1]) args.mode = argv[++i];
    else if (argv[i] === "--base" && argv[i + 1]) args.base = argv[++i];
    else if (argv[i] === "--scope" && argv[i + 1]) args.scope = argv[++i];
  }
  return args;
}

function getDiff(args) {
  try {
    let diff = "";
    if (args.scope === "branch" && args.base) {
      diff = execSync(`git diff ${args.base}...HEAD`, { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
    } else if (args.scope === "working-tree") {
      const staged = execSync("git diff --cached", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
      const unstaged = execSync("git diff", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
      diff = staged + "\n" + unstaged;
    } else {
      // auto: try staged+unstaged first, fall back to branch diff
      const staged = execSync("git diff --cached", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
      const unstaged = execSync("git diff", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
      diff = staged + "\n" + unstaged;
      if (diff.trim().length === 0) {
        // Try against default branch
        try {
          const defaultBranch = execSync("git rev-parse --abbrev-ref origin/HEAD", { encoding: "utf-8" }).trim().replace("origin/", "");
          diff = execSync(`git diff ${defaultBranch}...HEAD`, { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
        } catch {
          diff = execSync("git diff HEAD~1", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
        }
      }
    }
    return diff.slice(0, MAX_DIFF_CHARS);
  } catch (e) {
    return "";
  }
}

function loadPrompt(mode) {
  const promptDir = resolve(import.meta.dirname, "..", "prompts");
  const file = resolve(promptDir, `${mode}.md`);
  if (existsSync(file)) return readFileSync(file, "utf-8");
  return mode === "adversarial"
    ? "You are performing an adversarial code review. Find the strongest reasons this change should not ship."
    : "You are performing a thorough code review. Find bugs, security issues, and quality problems.";
}

async function callGemini(systemPrompt, diff, apiKey) {
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${systemPrompt}\n\n## Code Diff\n\n\`\`\`diff\n${diff}\n\`\`\`\n\nProvide your review as structured JSON matching this schema:\n{\n  "verdict": "approve" | "needs-attention" | "reject",\n  "summary": "1-2 sentence assessment",\n  "findings": [\n    {\n      "severity": "critical" | "high" | "medium" | "low",\n      "file": "path/to/file",\n      "line_start": 1,\n      "line_end": 10,\n      "title": "short title",\n      "body": "detailed explanation",\n      "recommendation": "concrete fix",\n      "confidence": 0.9\n    }\n  ]\n}\n\nReturn ONLY valid JSON. No markdown fences, no preamble.`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    },
  };

  const resp = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini API error ${resp.status}: ${errText.slice(0, 500)}`);
  }

  const data = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty Gemini response");

  // Parse JSON, stripping any markdown fences if present
  const cleaned = text.replace(/^```json?\n?/m, "").replace(/\n?```$/m, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Gemini sometimes produces invalid JSON with unescaped chars in strings.
    // Try to fix common issues: control chars inside string values
    const sanitized = cleaned.replace(/[\x00-\x1f]/g, (c) =>
      c === "\n" ? "\\n" : c === "\t" ? "\\t" : c === "\r" ? "\\r" : ""
    );
    try {
      return JSON.parse(sanitized);
    } catch {
      // Last resort: return the raw text as a summary
      return {
        verdict: "needs-attention",
        summary: cleaned.slice(0, 500),
        findings: [],
        _raw: true,
      };
    }
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error(JSON.stringify({ error: "GEMINI_API_KEY not set. Run /gemini:setup to configure." }));
    process.exit(1);
  }

  const diff = getDiff(args);
  if (!diff.trim()) {
    console.log(JSON.stringify({ verdict: "approve", summary: "No changes to review.", findings: [] }));
    return;
  }

  const prompt = loadPrompt(args.mode);
  const result = await callGemini(prompt, diff, apiKey);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ error: e.message }));
  process.exit(1);
});
