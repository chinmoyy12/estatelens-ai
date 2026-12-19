import { useState } from 'react';
import { Bot, Send, Wrench } from 'lucide-react';
import { apiClient } from '../lib/client';

const QUICK_PROMPTS = [
  'Why is my latest property priced this way and what information is missing?',
  'What are the climate and flood risks in Paris and nearby neighborhood amenities?',
  'Compare my saved properties and summarize their economics',
  'What would happen if monthly rental income increased by 15% or purchase price were reduced?',
];

export function CopilotPage() {
  const [question, setQuestion] = useState('');
  const [city, setCity] = useState('Paris');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<Record<string, any>>>([]);

  const ask = async (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    setLoading(true);
    setQuestion('');
    try {
      const res = await apiClient.copilotChat({ question: clean, city });
      setMessages((prev) => [...prev, res]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Estate Copilot (Tool-Grounded Agent)</h1>
          <p className="text-sm text-slate-500">
            Executes real backend valuation, SHAP, OSM geospatial, Open-Meteo risk, and cash-flow tools with source citations.
          </p>
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="Paris">Context: Paris</option>
          <option value="Singapore">Context: Singapore</option>
          <option value="New York">Context: New York</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void ask(p)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {p}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {messages.map((m, idx) => (
          <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-semibold text-slate-500">Question: {m.question}</div>
            <div className="flex flex-wrap gap-1.5">
              {(m.tools_called || []).map((t: Record<string, any>, ti: number) => (
                <span key={ti} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <Wrench className="h-3 w-3 text-teal-600" /> {t.tool} ({t.status})
                </span>
              ))}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {m.answer_markdown}
            </pre>
            {m.citations?.length > 0 && (
              <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800">
                <strong>Citations:</strong>{' '}
                {m.citations.map((c: Record<string, string>) => `${c.source} (${c.date})`).join(' · ')}
              </div>
            )}
          </div>
        ))}
        {messages.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <Bot className="mx-auto h-10 w-10 text-teal-600" />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Select a prompt above or ask Estate Copilot about a valuation, market risks, comparables, or rental scenarios.
            </p>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask Estate Copilot a property intelligence question..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-[#102A43] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-60"
        >
          <Send className="h-4 w-4" /> {loading ? 'Running Tools...' : 'Ask'}
        </button>
      </form>
    </div>
  );
}
