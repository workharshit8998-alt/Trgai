# TRG AI Workspace (Fixed)

## What was fixed
1. **CORS Proxy (`api/chat.js`)** — Routes API requests through `/api/chat` on your own Vercel origin so browsers never block OpenAI-compatible APIs (Coarena, DeepSeek, etc.) with CORS errors. Automatically falls back to direct `fetch()` when opened locally or if `/api/chat` is unavailable.
2. **Auto-save typed keys on Save** — Clicking **Save** now automatically saves any API keys typed in the input boxes (even if you forgot to click **+ Add**).
3. **Key sanitizer** — Automatically strips accidental quotes and `<angle brackets>` around pasted keys (e.g. `<coa_...>` becomes `coa_...`).
4. **Custom Base URL normalizer** — Strips trailing slashes and accidental `/chat/completions` suffixes automatically.
5. **Safe model ID splitting** — Fixes `split(':')` bug so custom model IDs containing `:` (e.g. `llama3:8b`) work properly.
6. **Smarter `Test` button & error display** — Uses safe token limits (`max_completion_tokens` for `o1`/`o3` models, `max_tokens: 5` for others) and displays the exact failure reason right below each key row in Settings.
7. **Non-streaming JSON fallback** — If a custom OpenAI-compatible endpoint returns plain JSON instead of SSE streaming, the response still renders instead of showing an empty bubble.

## How to deploy to Vercel
1. Upload/push all files (`index.html`, `manifest.json`, `icon.svg`, `vercel.json`, and the `api/chat.js` folder) to your GitHub repo connected to Vercel (or run `vercel --prod` from this folder).
2. Open your deployed site → **⚙ Settings**.
3. Enable **Custom (OpenAI-compatible)**, enter:
   - **Base URL:** `https://coarena.ai/api/v1`
   - **Model name:** `deepseek-v4-1-flash-1017`
   - **API key:** your Coarena key (no brackets or quotes)
4. Click **Save** and pick your model from the top-left dropdown.


## v2 Polish Added
- **Full Markdown rendering** (`**bold**`, `*italic*`, headings, lists, blockquotes, links, inline code, and fenced code blocks with **Copy** + **Download** buttons).
- **Real downloadable file cards** (`[[FILE:filename.ext]]...[[/FILE]]`) rendered right inside chat bubbles with **Copy** and **↓ Download** buttons.
- **Clearer DeepSeek balance error** (`Insufficient balance / credits on this API key` instead of `Rate limited (60s)`).


## Background tasks

The Background Tasks panel submits work to a server-side worker. Jobs continue after the browser is closed. Results are retained for seven days in Upstash Redis.

### Required Vercel environment variables

Create an Upstash Redis database and a QStash token, then add:

- `UPSTASH_REDIS_REST_URL` — Redis REST URL.
- `UPSTASH_REDIS_REST_TOKEN` — Redis REST token.
- `QSTASH_TOKEN` — QStash token.
- `TASK_ENCRYPTION_SECRET` — long random secret used to encrypt API keys at rest.
- `TASK_WORKER_SECRET` — long random secret used to authenticate worker deliveries.
- `APP_URL` — deployed origin, e.g. `https://trgai.vercel.app` (no trailing slash).

Redeploy after adding the variables. Background mode currently supports Gemini, DeepSeek, OpenAI, and custom OpenAI-compatible providers. Anthropic is not yet supported by the background worker. Provider keys are encrypted before being stored in Redis and removed from task records after completion or failure. This first version provides task polling inside the app; reliable push notifications are a separate follow-up.


## Account, profile, memory and integrations

- **Profile settings:** signed-in users can edit their display name in Account.
- **Memory:** add, edit and delete saved memory items from the Memory panel.
- **Cloud & Memory plugin:** shows whether Supabase cloud workspace sync is connected and opens account settings.
- **GitHub plugin:** connect a fine-grained personal access token, browse repositories and folders, attach source files to a chat, switch branches, refresh repository files, and commit generated file cards to the selected repository.
- **Vercel plugin:** inspect recent deployments using a Vercel API token.
- **Web Search plugin:** enable Tavily search and add results to chat context.
- **AI providers:** add multiple provider keys and custom OpenAI-compatible providers in Settings.

GitHub and Vercel tokens, plus model-provider API keys, remain in browser local storage and are excluded from Supabase cloud sync. Do not share these tokens or screenshots containing them. GitHub commits are explicit user-triggered actions from a generated file card; the app does not silently push changes.

## Hermes Agent integration

TRG AI includes an optional **Agent Mode** connector for a separately hosted Nous Research Hermes Agent API server.

1. Host Hermes Agent in a persistent environment; the static Vercel frontend does not run the Hermes runtime.
2. Enable its OpenAI-compatible API server with `API_SERVER_ENABLED=true` and set a strong private `API_SERVER_KEY`.
3. Keep the API server behind HTTPS. Configure a narrow `API_SERVER_CORS_ORIGINS` allowlist if connecting directly from a browser; TRG AI can also use its Vercel API proxy.
4. In TRG AI, open **Settings → Hermes Agent**, enter the server URL ending in `/v1` and the API server key, then save.
5. Tap **Find & test working models**, or use **Agent Mode** in the top bar to connect and select the Hermes agent model.

The default Hermes model alias is usually `hermes-agent`; use the exact model ID returned by the server's `/models` endpoint if it differs.

**Security:** Hermes can expose powerful tools such as terminal and file operations. Only connect an HTTPS server you own and trust. Protect its API key, restrict access, and do not expose the gateway without authentication. The key is stored in this browser's local provider settings and is excluded from cloud workspace sync.
