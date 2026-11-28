import { parseProviderPlan, providerTool, type AssistantPlan, type ToolName } from './assistant-plan.js'

const vnDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
export function providerSettings() {
  const key = process.env.CUSTOMERHUB_OPENAI_API_KEY?.trim()
  const model = process.env.CUSTOMERHUB_OPENAI_MODEL?.trim()
  return key && model && /^[a-zA-Z0-9_.:-]{1,120}$/.test(model) ? { key, model } : null
}

type Proposal = { kind: 'selected'; plan: AssistantPlan } | { kind: 'unsupported' | 'unavailable' | 'invalid' }

export async function proposeTool(settings: NonNullable<ReturnType<typeof providerSettings>>, question: string, names: ToolName[]): Promise<Proposal> {
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${settings.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.model, store: false, parallel_tool_calls: false, max_output_tokens: 650,
        instructions: `Choose one read-only CustomerHub function for the Vietnamese or English question. Today in Vietnam is ${vnDate.format(new Date())}. Never infer a UUID or invent filters. Use null for unspecified values. For an unsupported request, make no tool call. Do not generate facts or a report yourself.`,
        input: [{ role: 'user', content: question }],
        tools: names.map(providerTool),
      }),
    })
    if (!response.ok) {
      await response.body?.cancel()
      return { kind: 'unavailable' }
    }
    const payload = await response.json() as { status?: unknown; output?: unknown }
    if (payload.status !== 'completed' || !Array.isArray(payload.output)) return { kind: 'unavailable' }
    const calls = payload.output.filter((item: unknown) => item && typeof item === 'object' && 'type' in item && item.type === 'function_call')
    if (calls.length === 0) return { kind: 'unsupported' }
    if (calls.length !== 1) return { kind: 'invalid' }
    const { name, arguments: raw } = calls[0] as { name?: unknown; arguments?: unknown }
    if (!names.some((tool) => tool === name)) return { kind: 'invalid' }
    const plan = parseProviderPlan(name, raw)
    return plan ? { kind: 'selected', plan } : { kind: 'invalid' }
  } catch {
    return { kind: 'unavailable' }
  }
}
