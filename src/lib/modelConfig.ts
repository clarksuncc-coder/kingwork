export type ModelConfig = {
  provider: 'openai-compatible'
  baseUrl: string
  apiKey: string
  model: string
}

const STORAGE_KEY = 'kingwork.modelConfig'

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  provider: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4.1-mini',
}

export function loadModelConfig(): ModelConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_MODEL_CONFIG }
    const parsed = JSON.parse(raw) as Partial<ModelConfig>
    return {
      ...DEFAULT_MODEL_CONFIG,
      ...parsed,
      provider: 'openai-compatible',
      baseUrl: (parsed.baseUrl || DEFAULT_MODEL_CONFIG.baseUrl).replace(/\/$/, ''),
    }
  } catch {
    return { ...DEFAULT_MODEL_CONFIG }
  }
}

export function saveModelConfig(config: ModelConfig): void {
  const normalized: ModelConfig = {
    ...config,
    provider: 'openai-compatible',
    baseUrl: config.baseUrl.trim().replace(/\/$/, ''),
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
}
