// 智物精管·视忆 — 语音转文字代理
// 环境变量：
//   STT_BASE_URL  OpenAI 兼容服务地址，例如 https://api.openai.com/v1
//   STT_API_KEY   语音转写 API Key（服务端保存）
//   STT_MODEL     默认 glm-asr
//   STT_LANGUAGE  默认 zh
// 未设置 STT_API_KEY 时会回退使用 AI_API_KEY。

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-zhiwu-client',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const guestUsage: Record<string, { count: number; reset: number }> = {};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function decodeAudio(dataUrl: string) {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('音频格式不正确');
  const mimeType = match[1] || 'audio/webm';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, mimeType };
}

function extensionFor(mimeType: string) {
  if (/mp4|m4a/i.test(mimeType)) return 'm4a';
  if (/mpeg|mp3/i.test(mimeType)) return 'mp3';
  if (/ogg/i.test(mimeType)) return 'ogg';
  if (/wav/i.test(mimeType)) return 'wav';
  return 'webm';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const auth = req.headers.get('authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    const apikey = (req.headers.get('apikey') || '').trim();
    const clientKey = (req.headers.get('x-zhiwu-client') || '').trim();
    const keyMatches = !!apikey && (!anonKey || apikey === anonKey);
    const allowGuest = !!clientKey && keyMatches;
    let verified = false;
    if (token && !token.startsWith('sb_publishable_') && supabaseUrl) {
      const verify = await fetch(supabaseUrl + '/auth/v1/user', {
        headers: { apikey: anonKey || token, Authorization: 'Bearer ' + token },
      });
      verified = verify.ok;
    }
    if (!verified && !allowGuest) {
      return json({ ok: false, error: '请先登录后再使用语音识别' }, 401);
    }
    if (!verified) {
      const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
      const now = Date.now();
      const bucket = guestUsage[ip] || { count: 0, reset: now + 3600000 };
      if (now > bucket.reset) { bucket.count = 0; bucket.reset = now + 3600000; }
      bucket.count += 1;
      guestUsage[ip] = bucket;
      if (bucket.count > 30) return json({ ok: false, error: '语音体验次数过多，请稍后再试或登录后使用' }, 429);
    }

    const body = await req.json();
    const dataUrl = body && body.audio;
    if (!dataUrl || String(dataUrl).length > 12_000_000) {
      return json({ ok: false, error: '录音为空或文件过大（请控制在 8MB 内）' }, 400);
    }
    const { bytes, mimeType } = decodeAudio(String(dataUrl));
    const baseUrl = (Deno.env.get('STT_BASE_URL') || Deno.env.get('AI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const apiKey = Deno.env.get('STT_API_KEY') || Deno.env.get('AI_API_KEY') || '';
    const model = Deno.env.get('STT_MODEL') || 'glm-asr';
    const language = Deno.env.get('STT_LANGUAGE') || 'zh';
    if (!apiKey) {
      return json({ ok: false, code: 'STT_NOT_CONFIGURED', error: '语音转写服务未配置 STT_API_KEY' }, 503);
    }

    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mimeType }), 'voice.' + extensionFor(mimeType));
    form.append('model', model);
    form.append('language', language);
    form.append('response_format', 'json');
    form.append('prompt', '家庭物品管理语音指令，例如：查找雨伞、添加牛奶放在冰箱、删除体温计。');

    const response = await fetch(baseUrl + '/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey },
      body: form,
    });
    const raw = await response.text();
    let data: any = null;
    try { data = JSON.parse(raw); } catch (_e) { data = null; }
    if (!response.ok) {
      const msg = data?.error?.message || data?.message || data?.error || raw.slice(0, 300) || ('HTTP ' + response.status);
      return json({ ok: false, error: '语音转写失败：' + String(msg) }, 502);
    }
    const text = String(data?.text || data?.result || data?.transcript || '').trim();
    if (!text) return json({ ok: false, error: '没有识别到语音内容' }, 422);
    return json({ ok: true, text });
  } catch (error) {
    return json({ ok: false, error: String((error as Error)?.message || error) }, 500);
  }
});