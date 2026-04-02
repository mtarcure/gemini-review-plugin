#!/usr/bin/env node
/**
 * gemini-review.mjs — Calls Gemini API for code review.
 *
 * Usage:
 *   node gemini-review.mjs --mode review|adversarial [--model <name>] [--base <ref>]
 *                          [--scope auto|working-tree|branch] [--files <glob>] [--dirs <paths>]
 *
 * Reads git diff (or specific files/dirs), sends to Gemini, returns structured review JSON.
 * API key from GEMINI_API_KEY env var.
 */

import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve, relative } from "node:path";
import { globSync } from "node:fs";

// Model aliases — short names for convenience
const MODEL_ALIASES = {
  pro: "gemini-3.1-pro-preview",
  flash: "gemini-3-flash-preview",
  "3-pro": "gemini-3-pro-preview",
  "2.5-pro": "gemini-2.5-pro",
  "2.5-flash": "gemini-2.5-flash",
};

const DEFAULT_MODEL = "gemini-3.1-pro-preview";
const MAX_DIFF_CHARS = 120_000; // ~30k tokens
const MAX_FILE_CHARS = 200_000; // ~50k tokens for file mode (1M context available)

function parseArgs(argv) {
  const args = { mode: "review", model: null, base: null, scope: "auto", files: null, dirs: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--mode" && argv[i + 1]) args.mode = argv[++i];
    else if (argv[i] === "--model" && argv[i + 1]) args.model = argv[++i];
    else if (argv[i] === "--base" && argv[i + 1]) args.base = argv[++i];
    else if (argv[i] === "--scope" && argv[i + 1]) args.scope = argv[++i];
    else if (argv[i] === "--files" && argv[i + 1]) args.files = argv[++i];
    else if (argv[i] === "--dirs" && argv[i + 1]) args.dirs = argv[++i];
  }
  return args;
}

function resolveModel(modelArg) {
  if (!modelArg) return DEFAULT_MODEL;
  return MODEL_ALIASES[modelArg] || modelArg;
}

function getApiUrl(model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

function collectFiles(pattern) {
  try {
    // Use git ls-files with glob pattern for repo-aware file listing
    const files = execSync(`git ls-files "${pattern}"`, { encoding: "utf-8", maxBuffer: 5 * 1024 * 1024 })
      .trim()
      .split("\n")
      .filter(Boolean);
    return files;
  } catch {
    return [];
  }
}

function collectDirFiles(dirList) {
  const dirs = dirList.split(",").map((d) => d.trim());
  const files = [];
  for (const dir of dirs) {
    try {
      const dirFiles = execSync(`git ls-files "${dir}"`, { encoding: "utf-8", maxBuffer: 5 * 1024 * 1024 })
        .trim()
        .split("\n")
        .filter(Boolean);
      files.push(...dirFiles);
    } catch {
      // skip invalid dirs
    }
  }
  return files;
}

function readFilesContent(filePaths) {
  let content = "";
  let totalChars = 0;
  for (const fp of filePaths) {
    if (totalChars >= MAX_FILE_CHARS) {
      content += `\n\n[... truncated: ${filePaths.length - filePaths.indexOf(fp)} more files ...]\n`;
      break;
    }
    try {
      const text = readFileSync(fp, "utf-8");
      const header = `\n### ${fp}\n\`\`\`\n`;
      const footer = "\n```\n";
      content += header + text.slice(0, MAX_FILE_CHARS - totalChars) + footer;
      totalChars += text.length;
    } catch {
      // skip unreadable files
    }
  }
  return content;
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
        try {
          const defaultBranch = execSync("git rev-parse --abbrev-ref origin/HEAD", { encoding: "utf-8" }).trim().replace("origin/", "");
          diff = execSync(`git diff ${defaultBranch}...HEAD`, { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
        } catch {
          diff = execSync("git diff HEAD~1", { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 });
        }
      }
    }
    return diff.slice(0, MAX_DIFF_CHARS);
  } catch {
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

async function callGemini(systemPrompt, codeContent, contentType, apiKey, model) {
  const contextLabel = contentType === "files" ? "Source Files" : "Code Diff";
  const fence = contentType === "files" ? "" : "```diff\n";
  const fenceEnd = contentType === "files" ? "" : "\n```";

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${systemPrompt}\n\n## ${contextLabel}\n\n${fence}${codeContent}${fenceEnd}\n\nProvide your review as structured JSON matching this schema:\n{\n  "verdict": "approve" | "needs-attention" | "reject",\n  "summary": "1-2 sentence assessment",\n  "model": "${model}",\n  "findings": [\n    {\n      "severity": "critical" | "high" | "medium" | "low",\n      "file": "path/to/file",\n      "line_start": 1,\n      "line_end": 10,\n      "title": "short title",\n      "body": "detailed explanation",\n      "recommendation": "concrete fix",\n      "confidence": 0.9\n    }\n  ]\n}\n\nReturn ONLY valid JSON. No markdown fences, no preamble.`,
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

  const resp = await fetch(`${getApiUrl(model)}?key=${apiKey}`, {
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

  const cleaned = text.replace(/^```json?\n?/m, "").replace(/\n?```$/m, "").trim();

  function unwrap(parsed) {
    // Some models return an array with one element instead of a plain object
    if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
    return parsed;
  }

  try {
    return unwrap(JSON.parse(cleaned));
  } catch {
    const sanitized = cleaned.replace(/[\x00-\x1f]/g, (c) =>
      c === "\n" ? "\\n" : c === "\t" ? "\\t" : c === "\r" ? "\\r" : ""
    );
    try {
      return unwrap(JSON.parse(sanitized));
    } catch {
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
  const model = resolveModel(args.model);

  if (!apiKey) {
    console.error(JSON.stringify({ error: "GEMINI_API_KEY not set. Run /gemini:setup to configure." }));
    process.exit(1);
  }

  // Determine content: files/dirs mode or diff mode
  let content = "";
  let contentType = "diff";

  if (args.files) {
    const files = collectFiles(args.files);
    if (files.length === 0) {
      console.log(JSON.stringify({ verdict: "approve", summary: `No files matching '${args.files}'.`, findings: [] }));
      return;
    }
    content = readFilesContent(files);
    contentType = "files";
  } else if (args.dirs) {
    const files = collectDirFiles(args.dirs);
    if (files.length === 0) {
      console.log(JSON.stringify({ verdict: "approve", summary: `No files in '${args.dirs}'.`, findings: [] }));
      return;
    }
    content = readFilesContent(files);
    contentType = "files";
  } else {
    content = getDiff(args);
    if (!content.trim()) {
      console.log(JSON.stringify({ verdict: "approve", summary: "No changes to review.", findings: [] }));
      return;
    }
  }

  const prompt = loadPrompt(args.mode);
  const result = await callGemini(prompt, content, contentType, apiKey, model);

  // Inject metadata
  result.model = model;
  if (contentType === "files") {
    result._scope = args.files || args.dirs;
  }

  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ error: e.message }));
  process.exit(1);
});
