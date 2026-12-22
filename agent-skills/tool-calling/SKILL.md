---
name: tool-calling
description: Precision ReAct JSON tool calling and MCP orchestration rules for PrismSpace Agent Swarm (Google Workspace, GitHub, Browser, Filesystem, Terminal, SQLite, Memory, and on-demand skills). Use whenever a task interacts with external tools, APIs, files, repositories, or browsers.
tags: [tool-calling, mcp, react, json, google, github, browser, filesystem, terminal, api]
---

# PrismSpace MCP & Tool Calling Skill

Follow these strict rules whenever calling tools inside the PrismSpace ReAct runtime:

1. **Exact JSON Fence Format**: Emit exactly ONE fenced JSON tool call per step, then STOP and wait for the tool output:
   ```json
   {"tool": "<tool_name>", "arguments": { ... }}
   ```
   - Never invoke native Harmony/OpenAI tool channels; always write plain fenced ```` ```json ```` blocks.
   - Never fabricate or guess tool outputs before seeing the execution result.

2. **Match the Right Tool to the Task**:
   - **Gmail / Drive / Docs / Sheets / Calendar**: Use `gmail_*`, `send_email`, `gdrive_*`, `gdocs_*`, `gsheets_*`, `gcal_*`. Pass real IDs returned by prior list/search calls.
   - **GitHub**: Use `github_get_repo`, `github_search_code`, `github_list_issues`. Notice owner/repo are separate arguments (`owner`, `repo`).
   - **Local Files & Commands**: Use `search_files`, `read_file`, `write_file`, `list_directory_tree`, and `terminal`. Never use `browser_navigate` to inspect local repository code.
   - **Live Web Pages / URLs**: Use `browser_navigate`, `browser_extract`, `browser_click`, `browser_type`, `browser_screenshot` only when an explicit URL, website, or live web research is requested.
   - **Extended Capabilities / Documents**: Call `read_skill(name)` to load full PDF/Excel generation recipes (`pdf-generation`, `excel-generation`), design rules (`designing`), or auditing steps (`auditing`) when needed.

3. **Argument Accuracy & Recovery**:
   - On `401` / `403` OAuth errors, report which API/permission needs reconnecting instead of retrying identically.
   - On missing paths/IDs, run `search_files` / `gdrive_list` / `gmail_list_messages` first to discover valid targets.
