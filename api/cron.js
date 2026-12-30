// Vercel Edge Cron Job: /api/cron.js
// Runs automatically on Vercel's servers even when your phone is off.
// Configure these Environment Variables in Vercel → Project Settings → Environment Variables:
//   CRON_API_KEY       (required) Your AI API key (Coarena, OpenRouter, etc.)
//   CRON_BASE_URL      (optional) Default: https://coarena.ai/api/v1
//   CRON_MODEL         (optional) Default: deepseek-v4-1-flash-1017
//   CRON_PROMPT        (optional) Default: daily briefing prompt
//   CRON_SECRET        (optional) Bearer token Vercel sends to authorize cron calls
//   TELEGRAM_BOT_TOKEN (optional) Send output to Telegram
//   TELEGRAM_CHAT_ID   (optional) Telegram chat ID
//   DISCORD_WEBHOOK_URL(optional) Send output to Discord webhook

export const config = {
  runtime: 'edge',
};

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async function handler(req) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${secret}`) {
      return json(401, { error: 'Unauthorized' });
    }
  }

  const apiKey = process.env.CRON_API_KEY;
  if (!apiKey) {
    return json(200, {
      ok: false,
      message: 'Set CRON_API_KEY in Vercel Environment Variables to enable server-side background runs.',
    });
  }

  const baseUrl = (process.env.CRON_BASE_URL || 'https://coarena.ai/api/v1').replace(/\/+$/, '');
  const model = process.env.CRON_MODEL || 'deepseek-v4-1-flash-1017';
  const prompt = process.env.CRON_PROMPT || 'Give a concise, useful daily check-in message with 3 quick productivity tips for today.';

  try {
    const aiRes = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
      }),
    });

    if (!aiRes.ok) {
      const errBody = await aiRes.text().catch(() => '');
      return json(502, { ok: false, error: `AI HTTP ${aiRes.status}`, detail: errBody.slice(0, 300) });
    }

    const aiJson = await aiRes.json();
    const reply = aiJson.choices?.[0]?.message?.content || '(empty reply)';

    const delivered = [];

    // Optional Telegram delivery
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const tgChat = process.env.TELEGRAM_CHAT_ID;
    if (tgToken && tgChat) {
      const tgRes = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: tgChat, text: reply.slice(0, 4000) }),
      });
      if (tgRes.ok) delivered.push('telegram');
    }

    // Optional Discord delivery
    const discordUrl = process.env.DISCORD_WEBHOOK_URL;
    if (discordUrl) {
      const dRes = await fetch(discordUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: reply.slice(0, 1950) }),
      });
      if (dRes.ok) delivered.push('discord');
    }

    return json(200, {
      ok: true,
      model,
      delivered,
      preview: reply.slice(0, 200),
      ranAt: new Date().toISOString(),
    });
  } catch (err) {
    return json(500, { ok: false, error: err?.message || 'Cron failed' });
  }
}
