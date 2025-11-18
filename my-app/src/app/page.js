"use client";

import { useEffect, useMemo, useState } from "react";
import LoadingSpinner from "@/components/LoadingSpinner";
import ErrorBanner from "@/components/ErrorBanner";

const HISTORY_KEY = "ai_summarizer_history_v1";

export default function Home() {
  const [inputText, setInputText] = useState("");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Parameter controls
  const [maxNewTokens, setMaxNewTokens] = useState(80);
  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.9);

  // History
  const [history, setHistory] = useState([]);

  // Load history on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  // Persist history helper
  function saveHistory(next) {
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  function addToHistory(entry) {
    const next = [entry, ...history].slice(0, 50); // cap at 50
    saveHistory(next);
  }

  function clearHistory() {
    saveHistory([]);
  }

  function loadRun(run) {
    setInputText(run.text || "");
    setSummary(run.summary || "");
    if (run.params) {
      if (typeof run.params.max_new_tokens === "number")
        setMaxNewTokens(run.params.max_new_tokens);
      if (typeof run.params.temperature === "number")
        setTemperature(run.params.temperature);
      if (typeof run.params.top_p === "number")
        setTopP(run.params.top_p);
    }
    setError("");
    window?.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  // ---- NEW: Export / Import helpers ----
  function exportHistoryJSON() {
    try {
      const blob = new Blob([JSON.stringify(history, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      a.href = url;
      a.download = `summarizer-history-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError("Could not export history.");
    }
  }

  async function importHistoryJSON(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const incoming = JSON.parse(text);
      if (!Array.isArray(incoming)) throw new Error("Invalid file format.");

      // Merge + dedupe (prefer existing IDs; fall back to text|summary|timestamp key)
      const map = new Map(
        history.map((h) => [String(h.id ?? `${h.text}|${h.summary}|${h.timestamp}`), h])
      );

      for (const r of incoming) {
        const key = String(r.id ?? `${r.text}|${r.summary}|${r.timestamp}`);
        if (!map.has(key)) {
          map.set(key, {
            id: r.id ?? Date.now() + Math.random(),
            text: r.text || "",
            summary: r.summary || "",
            params: r.params || {},
            timestamp: r.timestamp || new Date().toISOString(),
          });
        }
      }

      const merged = Array.from(map.values()).sort(
        (a, b) => (b.id ?? 0) - (a.id ?? 0)
      );
      saveHistory(merged);
    } catch (e) {
      setError("Could not import history: " + (e?.message || "Unknown error"));
    }
  }
  // --------------------------------------

  async function handleSummarize(e) {
    e.preventDefault();
    setError("");
    setSummary("");

    const text = inputText.trim();
    if (!text) {
      setError("Please enter some text to summarize.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          max_new_tokens: maxNewTokens,
          temperature,
          top_p: topP,
        }),
      });

      // Safer response parsing: only json() if server says it's JSON
      const ct = res.headers.get("content-type") || "";
      let data;
      if (ct.includes("application/json")) {
        data = await res.json();
      } else {
        const textBody = await res.text();
        throw new Error(textBody || `HTTP ${res.status}`);
      }

      if (!res.ok) {
        setError(data?.error || `HTTP ${res.status}`);
      } else {
        setSummary(data.summary || "");
        addToHistory({
          id: Date.now(),
          text,
          summary: data.summary || "",
          params: {
            max_new_tokens: maxNewTokens,
            temperature,
            top_p: topP,
          },
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      console.error(err);
      setError("Something went wrong while calling the API.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(summary || "");
    } catch {
      /* ignore */
    }
  }

  function handleReset() {
    setInputText("");
    setSummary("");
    setError("");
  }

  const charCount = inputText.length;
  const charHint = useMemo(() => {
    if (charCount > 8000) return "⚠️ Very long input — consider trimming.";
    if (charCount > 1500) return "Tip: Long inputs summarize best.";
    if (charCount < 40) return "Tip: Provide 1–3 sentences for clearer results.";
    return "";
  }, [charCount]);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-50 py-8">
      <div className="mx-auto w-full max-w-6xl px-4 grid gap-6 md:grid-cols-[2fr,1fr]">
        {/* Left: form + result */}
        <div className="space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold">AI Summarizer</h1>
            <p className="text-sm text-slate-300">
              Paste some text, tweak settings, and summarize with Hugging Face.
            </p>
          </div>

          <form onSubmit={handleSummarize} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Input text</label>
              <textarea
                className="w-full min-h-[180px] rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="Paste 1–3 paragraphs of text here for best results..."
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{charCount} chars</span>
                <span>{charHint}</span>
              </div>
            </div>

            {/* Parameter controls */}
            <div className="grid gap-4 md:grid-cols-3 bg-slate-950/60 border border-slate-800 rounded-lg p-3">
              <div className="space-y-2">
                <label className="text-xs font-medium flex justify-between">
                  <span>Max new tokens</span>
                  <span className="text-slate-400">{maxNewTokens}</span>
                </label>
                <input
                  type="range"
                  min={20}
                  max={200}
                  step={10}
                  value={maxNewTokens}
                  onChange={(e) => setMaxNewTokens(Number(e.target.value))}
                  className="w-full"
                />
                <p className="text-[11px] text-slate-400">Higher = longer summary.</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium flex justify-between">
                  <span>Temperature</span>
                  <span className="text-slate-400">{temperature.toFixed(1)}</span>
                </label>
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-full"
                />
                <p className="text-[11px] text-slate-400">Lower = focused. Higher = creative.</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium flex justify-between">
                  <span>Top p</span>
                  <span className="text-slate-400">{topP.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={1.0}
                  step={0.05}
                  value={topP}
                  onChange={(e) => setTopP(Number(e.target.value))}
                  className="w-full"
                />
                <p className="text-[11px] text-slate-400">Samples from likely tokens.</p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={isLoading}
                className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-60 disabled:cursor-not-allowed text-sm font-medium inline-flex items-center gap-2"
              >
                {isLoading ? <LoadingSpinner label="Summarizing…" /> : "Summarize with AI"}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
              >
                Reset
              </button>

              {summary && (
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
                >
                  Copy summary
                </button>
              )}
            </div>
          </form>

          {/* Error banner */}
          <ErrorBanner message={error} onDismiss={() => setError("")} />

          {/* Result */}
          {summary && (
            <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm space-y-1">
              <h2 className="font-semibold">Summary</h2>
              <p>{summary}</p>
            </div>
          )}
        </div>

        {/* Right: history */}
        <aside className="space-y-3">
          {/* ---- UPDATED HEADER WITH IMPORT/EXPORT ---- */}
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">History</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportHistoryJSON}
                className="text-[12px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
              >
                Export JSON
              </button>
              <label className="text-[12px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer">
                Import JSON
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => importHistoryJSON(e.target.files?.[0])}
                />
              </label>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  className="text-[12px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
          {/* ------------------------------------------ */}

          <div className="space-y-2">
            {history.length === 0 ? (
              <p className="text-sm text-slate-400">No runs yet.</p>
            ) : (
              history.map((run) => (
                <div
                  key={run.id}
                  className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2"
                >
                  <div className="text-[11px] text-slate-400">
                    {new Date(run.timestamp).toLocaleString()}
                  </div>
                  <div className="text-sm">
                    <span className="font-medium">Input: </span>
                    <span className="block max-h-24 overflow-hidden">{run.text}</span>
                  </div>
                  <div className="text-sm">
                    <span className="font-medium">Summary: </span>
                    <span className="block max-h-24 overflow-hidden">{run.summary}</span>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => loadRun(run)}
                      className="text-[12px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(run.summary || "")}
                      className="text-[12px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                    >
                      Copy summary
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
