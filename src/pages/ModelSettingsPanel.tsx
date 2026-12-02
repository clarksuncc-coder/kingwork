import { useState } from 'react'
import { loadModelConfig, saveModelConfig, type ModelConfig } from '../lib/modelConfig'
import { testModelConnection } from '../lib/testModelConnection'

export function ModelSettingsPanel() {
  const [form, setForm] = useState<ModelConfig>(() => loadModelConfig())
  const [savedHint, setSavedHint] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; sample?: string } | null>(
    null,
  )

  function update<K extends keyof ModelConfig>(key: K, value: ModelConfig[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setSavedHint(null)
    setTestResult(null)
  }

  function onSave() {
    saveModelConfig(form)
    setForm(loadModelConfig())
    setSavedHint('已保存到浏览器 localStorage（开发阶段明文存储）')
  }

  async function onTest() {
    setTesting(true)
    setTestResult(null)
    saveModelConfig(form)
    const latest = loadModelConfig()
    setForm(latest)
    const result = await testModelConnection(latest)
    setTestResult(result)
    setTesting(false)
  }

  return (
    <div>
      <h2>模型与 API</h2>
      <p className="muted">
        OpenAI 兼容协议：填写 Base URL、API Key、模型名。Key 仅保存在本机浏览器。
      </p>

      <div className="form-card">
        <div className="form-grid">
          <label className="field">
            <span>供应商</span>
            <select value={form.provider} disabled>
              <option value="openai-compatible">OpenAI 兼容</option>
            </select>
          </label>

          <label className="field">
            <span>Base URL</span>
            <input
              value={form.baseUrl}
              onChange={(e) => update('baseUrl', e.target.value)}
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
            />
          </label>

          <label className="field">
            <span>API Key</span>
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => update('apiKey', e.target.value)}
              placeholder="sk-…"
              autoComplete="off"
            />
          </label>

          <label className="field">
            <span>默认模型</span>
            <input
              value={form.model}
              onChange={(e) => update('model', e.target.value)}
              placeholder="gpt-4.1-mini / deepseek-chat"
              autoComplete="off"
            />
          </label>
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onSave}>
            保存
          </button>
          <button type="button" className="btn primary" onClick={onTest} disabled={testing}>
            {testing ? '测试中…' : '保存并测试连接'}
          </button>
        </div>

        {savedHint ? <p className="hint-ok">{savedHint}</p> : null}

        {testResult ? (
          <div className={testResult.ok ? 'result ok' : 'result bad'}>
            <div>{testResult.message}</div>
            {testResult.sample ? (
              <div className="sample">模型回复：{testResult.sample}</div>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="muted foot-note">
        开发期通过 Vite 代理 <code>/kingwork-llm-proxy</code> 转发，避免浏览器 CORS。对话接入见 Step 3。
      </p>
    </div>
  )
}
