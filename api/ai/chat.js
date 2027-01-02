/**
 * Dyslexia Assistant - Server-Side AI Proxy (Vercel Serverless Function)
 * Keeps NVIDIA_API_KEY strictly on the server; browser calls POST /api/ai/chat.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  const apiKey = process.env.NVIDIA_API_KEY || '';
  const baseUrl = (process.env.AI_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
  const model = process.env.AI_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';

  if (!apiKey) {
    return res.status(503).json({ error: { message: 'AI service is not configured yet.' } });
  }

  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const upstreamBody = {
      model,
      messages: Array.isArray(payload.messages) ? payload.messages : [],
      temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.6,
      top_p: typeof payload.top_p === 'number' ? payload.top_p : 0.95,
      max_tokens: typeof payload.max_tokens === 'number' ? payload.max_tokens : 1024,
      parallel_tool_calls: true,
      stream: false
    };

    if (Array.isArray(payload.tools) && payload.tools.length > 0) {
      upstreamBody.tools = payload.tools;
      upstreamBody.tool_choice = payload.tool_choice || 'auto';
    }
    if (model.includes('nemotron')) {
      upstreamBody.chat_template_kwargs = { enable_thinking: false };
    }

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(upstreamBody)
    });

    const data = await upstream.text();
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(data);
  } catch {
    return res.status(502).json({ error: { message: 'AI service request failed.' } });
  }
}
