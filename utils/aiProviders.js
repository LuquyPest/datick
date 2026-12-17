// AI providers (v12, ROADMAP 5.1), chosen by the owner of the instance: one function each, same input
// and same output, so another one is added here and nowhere else.
//   anthropic — the Claude API, through its official SDK;
//   openai    — any service with the « chat completions » form: OpenAI, Mistral, Ollama, vLLM, LocalAI…
// complete({ system, text }) → { text, model, input, output } or { error }. The answer is plain text: no
// tool is ever offered to the model, so what it writes cannot act on anything.
const TIMEOUT_MS = 60000;
const MAX_TOKENS = 16000;

const allowPrivate = () => ['true', '1'].includes(process.env.AI_ALLOW_PRIVATE_HOSTS);
// Models whose safety filter may decline: the API then answers with another model in the same call
const FALLBACK = /^claude-(?:fable-5-[12]|opus-5(?:-5)?|sonnet-5-5)$/;

const byStatus = status => ({
  401: 'Le fournisseur d\'IA refuse la clé', 403: 'Le fournisseur d\'IA refuse la clé',
  404: 'Le fournisseur d\'IA ne connaît pas ce modèle ou cette adresse', 429: 'Le fournisseur d\'IA limite les demandes : réessaie plus tard',
}[status] || `Le fournisseur d'IA a répondu par une erreur (${status})`);
const TIMEOUT = 'Le fournisseur d\'IA n\'a pas répondu à temps';
const UNREACHABLE = 'Le fournisseur d\'IA est injoignable';
const REFUSED = 'Le fournisseur d\'IA a refusé cette demande';
const EMPTY = 'Le fournisseur d\'IA n\'a rien répondu';

async function anthropic(s, { system, text }) {
  const A = require('@anthropic-ai/sdk'); // loaded only when it is used
  const client = new A.Anthropic({ apiKey: s.token, authToken: null, timeout: TIMEOUT_MS, maxRetries: 1 });
  const params = { model: s.model, max_tokens: MAX_TOKENS, system, messages: [{ role: 'user', content: text }] };
  try {
    const r = FALLBACK.test(s.model)
      ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(params);
    if (r.stop_reason === 'refusal') return { error: REFUSED };
    return { text: r.content.filter(b => b.type === 'text').map(b => b.text).join(''), model: r.model, input: r.usage?.input_tokens, output: r.usage?.output_tokens };
  } catch (err) {
    if (err instanceof A.APIConnectionTimeoutError) return { error: TIMEOUT };
    if (err instanceof A.APIConnectionError) return { error: UNREACHABLE };
    if (err instanceof A.APIError) return { error: byStatus(err.status) };
    throw err;
  }
}

async function openai(s, { system, text }) {
  const { safeFetch } = require('./webhookEmitter');
  let r;
  try {
    r = await safeFetch(`${s.url}/chat/completions`, {
      method: 'POST', timeoutMs: TIMEOUT_MS, allowPrivate: allowPrivate(),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(s.token ? { Authorization: `Bearer ${s.token}` } : {}) },
      body: JSON.stringify({ model: s.model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: text }] }),
    });
  } catch (err) {
    if (err.blocked) return { error: 'Adresse du fournisseur d\'IA refusée (réseau local ou http) : voir AI_ALLOW_PRIVATE_HOSTS' };
    return { error: ['TimeoutError', 'AbortError'].includes(err.name) ? TIMEOUT : UNREACHABLE };
  }
  if (!r.ok) return { error: byStatus(r.status) };
  let d = null;
  try { d = JSON.parse(r.text); } catch { /* not the expected form */ }
  const choice = d?.choices?.[0];
  if (choice?.finish_reason === 'content_filter' || choice?.message?.refusal) return { error: REFUSED };
  return { text: choice?.message?.content, model: d?.model, input: d?.usage?.prompt_tokens, output: d?.usage?.completion_tokens };
}

const PROVIDERS = { anthropic, openai };

async function complete(s, prompt) {
  const r = await PROVIDERS[s.provider](s, prompt);
  if (r.error) return r;
  // Some local models write their reasoning in the answer
  const text = (typeof r.text === 'string' ? r.text : '').replace(/^\s*<think>[\s\S]*?<\/think>/i, '').trim();
  if (!text) return { error: EMPTY };
  const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return { text, model: String(r.model || s.model).slice(0, 100), input: n(r.input), output: n(r.output) };
}

module.exports = { PROVIDERS: Object.keys(PROVIDERS), complete, allowPrivate };
