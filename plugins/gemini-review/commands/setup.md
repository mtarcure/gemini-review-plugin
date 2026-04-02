---
description: Configure Gemini API key for code review
argument-hint: ''
disable-model-invocation: true
allowed-tools: Bash(echo:*), Bash(test:*), Read, AskUserQuestion
---

Set up the Gemini review plugin.

## Instructions

1. Check if GEMINI_API_KEY is already set:
```bash
test -n "$GEMINI_API_KEY" && echo "configured" || echo "not set"
```

2. If already configured, report success:
   - "Gemini API key is configured. You can use `/gemini:review` and `/gemini:adversarial-review`."

3. If not configured, tell the user:
   - "GEMINI_API_KEY is not set in your environment."
   - "Add it to your project's .env file or export it in your shell:"
   - "  export GEMINI_API_KEY=your-key-here"
   - "Get a key at https://aistudio.google.com/apikey"
   - "Then restart Claude Code or reload the session."

4. Verify the model is accessible (optional):
```bash
node -e "
  fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-pro-preview?key=' + process.env.GEMINI_API_KEY)
    .then(r => r.json())
    .then(d => console.log(d.name ? 'Model available: ' + d.name : 'Error: ' + JSON.stringify(d)))
    .catch(e => console.error('Connection failed: ' + e.message))
"
```
