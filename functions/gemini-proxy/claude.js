// 真的 Claude 呼叫（結構化輸出：output_config 指定 JSON schema；Sonnet 5.5 不支援強制指定工具）
import Anthropic from '@anthropic-ai/sdk';
import { MAX_TOKENS, MODEL, READING_TOOL } from './prompt.js';

let client;

// schema 預設是解讀用的；追問傳 FOLLOWUP_SCHEMA
// effort：回答前要想多少（沒傳就用模型預設）；思考的字數也算在 MAX_TOKENS 裡
// timeoutMs：這次最多等多久，套件自己重連的時間也算在內（連線馬上斷、對方忙線時會重連一次）
export async function callClaude(system, user, schema = READING_TOOL.input_schema, { timeoutMs = 55_000, effort } = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured');
  client ??= new Anthropic({ apiKey, maxRetries: 1 });
  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { format: { type: 'json_schema', schema }, ...(effort && { effort }) },
  }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
  const text = msg.content.find((b) => b.type === 'text')?.text;
  // usage 原樣取 API 回應；沒有的快取欄位算 0
  const u = msg.usage ?? {};
  const usage = {
    input_tokens: u.input_tokens ?? 0,
    output_tokens: u.output_tokens ?? 0,
    cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
  };
  // 解析失敗 reading 回 undefined，交給 handler 的格式檢查重叫（usage 照樣回報，這次呼叫還是花了錢）
  let reading;
  try {
    reading = text ? JSON.parse(text) : undefined;
  } catch {
    reading = undefined;
  }
  return { reading, usage, model: msg.model ?? MODEL, stopReason: msg.stop_reason, thinkingTokens: u.output_tokens_details?.thinking_tokens };
}
