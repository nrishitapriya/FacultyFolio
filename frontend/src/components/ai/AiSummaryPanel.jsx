import { useState } from 'react'
import { Copy, Check, Info, Sparkles, Wand2 } from 'lucide-react'

export function AiSummaryPanel({ summaryData, generating = false, onGenerateAi }) {
  const [copied, setCopied] = useState(false)

  if (!summaryData) return null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryData.summary_text || '')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="space-y-5">
      {!summaryData.groq_configured && (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sm text-sky-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
          <div>
            <p className="font-semibold">Structured Summary Mode (Groq Key Not Set)</p>
            <p className="mt-0.5 text-xs text-sky-800">
              Set <code className="font-mono">GROQ_API_KEY</code> in{' '}
              <code className="font-mono">backend/.env</code> to generate narrative summaries with
              Groq (<code className="font-mono">{summaryData.groq_model}</code>). Meanwhile, the
              structured summary below uses your real FDP and academic achievement records.
            </p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-teal-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Appraisal Summary
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                summaryData.ai_source === 'groq'
                  ? 'bg-teal-50 text-teal-700 ring-teal-200'
                  : 'bg-sky-50 text-sky-700 ring-sky-200'
              }`}
            >
              {summaryData.ai_source === 'groq'
                ? `Groq AI (${summaryData.groq_model})`
                : 'Structured Appraisal Brief'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onGenerateAi && (
              <button
                type="button"
                disabled={generating}
                onClick={onGenerateAi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {generating
                  ? 'Generating...'
                  : summaryData.groq_configured
                    ? 'Generate & Save with Groq AI'
                    : 'Generate & Save Summary'}
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
          {summaryData.summary_text}
        </pre>
      </div>
    </div>
  )
}
