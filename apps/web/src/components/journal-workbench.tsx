"use client";

import { useMemo, useState, useTransition } from "react";

import type { BacktestResult, BacktestSummary, JournalEntry as JournalRecord, StrategyInfo } from "@/lib/api";
import { createJournalEntry, deleteJournalEntry } from "@/lib/api";

type JournalWorkbenchProps = {
  highlights: string[];
  strategies: StrategyInfo[];
  backtests: BacktestSummary[];
  latestBacktest: BacktestResult | null;
  initialNotes: JournalRecord[];
};

type JournalFilter = "all" | "backtest" | "strategy" | "trade" | "note";

type JournalNote = JournalRecord;

type JournalEntry = {
  id: string;
  kind: Exclude<JournalFilter, "all">;
  title: string;
  detail: string;
  createdAt: string;
  badge: string;
  tone: "blue" | "orange" | "red" | "green";
};

export function JournalWorkbench({
  highlights,
  strategies,
  backtests,
  latestBacktest,
  initialNotes,
}: JournalWorkbenchProps) {
  const [filter, setFilter] = useState<JournalFilter>("all");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [notes, setNotes] = useState<JournalNote[]>(() => initialNotes);
  const [isSaving, startSaving] = useTransition();
  const [deletingIds, setDeletingIds] = useState<Record<number, boolean>>({});
  const [noteStatus, setNoteStatus] = useState("");
  const [noteError, setNoteError] = useState("");

  const entries = useMemo(
    () => buildEntries(strategies, backtests, latestBacktest, notes),
    [strategies, backtests, latestBacktest, notes],
  );

  const filteredEntries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      const matchesFilter = filter === "all" || entry.kind === filter;
      const matchesQuery =
        needle.length === 0 ||
        [entry.title, entry.detail, entry.badge].some((value) => value.toLowerCase().includes(needle));
      return matchesFilter && matchesQuery;
    });
  }, [entries, filter, query]);

  const stats = useMemo(() => {
    const totalRuns = backtests.length;
    const totalReturn = backtests.reduce((sum, item) => sum + (item.metrics.net_return_pct ?? 0), 0);
    const averageReturn = totalRuns > 0 ? totalReturn / totalRuns : 0;
    const activeStrategies = strategies.filter((item) => item.is_active).length;
    const latestMarket = latestBacktest ? `${latestBacktest.market_symbol} ${latestBacktest.timeframe}` : "暂无";
    const latestTradeCount = latestBacktest?.trades.length ?? 0;

    return [
      { label: "回测记录", value: totalRuns.toString(), hint: "最近历史结果" },
      { label: "活跃策略", value: activeStrategies.toString(), hint: "当前可用策略" },
      { label: "平均收益", value: `${averageReturn.toFixed(2)}%`, hint: "最近回测均值" },
      { label: "最近市场", value: latestMarket, hint: `交易数 ${latestTradeCount}` },
    ];
  }, [backtests, latestBacktest, strategies]);

  function addNote() {
    const text = draft.trim();
    if (!text) return;

    setNoteError("");
    setNoteStatus("");
    startSaving(async () => {
      try {
        const created = await createJournalEntry({
          title: text.slice(0, 40),
          content: text,
          tags: ["manual"],
        });
        setNotes((current) => [created, ...current]);
        setDraft("");
        setNoteStatus("笔记已保存");
      } catch (error) {
        setNoteError(error instanceof Error ? error.message : "保存笔记失败");
      }
    });
  }

  function removeNote(noteId: number) {
    setDeletingIds((current) => ({ ...current, [noteId]: true }));
    void deleteJournalEntry(noteId)
      .then(() => {
        setNotes((current) => current.filter((note) => note.id !== noteId));
        setNoteStatus("笔记已删除");
        setNoteError("");
      })
      .catch((error) => {
        setNoteError(error instanceof Error ? error.message : "删除笔记失败");
      })
      .finally(() => {
        setDeletingIds((current) => {
          const next = { ...current };
          delete next[noteId];
          return next;
        });
      });
  }

  async function copySummary() {
    const payload = buildSummaryText({ highlights, strategies, backtests, latestBacktest, notes });
    await navigator.clipboard.writeText(payload);
  }

  function exportJournal() {
    const payload = {
      exported_at: new Date().toISOString(),
      stats,
      highlights,
      strategies: strategies.map((item) => ({
        name: item.name,
        description: item.description,
        is_active: item.is_active,
        created_at: item.created_at,
        updated_at: item.updated_at,
      })),
      backtests,
      latest_backtest: latestBacktest,
      notes,
      timeline: entries,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `marketmind-journal-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mm-journal-layout">
      <div className="mm-journal-main">
        <section className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">复盘摘要</div>
              <div className="mm-section-subtitle">
                把最近回测、策略变化和市场重点收拢成一条可以检索的时间线。
              </div>
            </div>
            <div className="mm-journal-actions">
              <button type="button" className="mm-secondary-btn" onClick={copySummary}>
                复制摘要
              </button>
              <button type="button" className="mm-primary-btn" onClick={exportJournal}>
                导出 JSON
              </button>
            </div>
          </div>

          <div className="mm-grid-2" style={{ marginTop: 14 }}>
            {stats.map((item) => (
              <div key={item.label} className="mm-stat">
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <em>{item.hint}</em>
              </div>
            ))}
          </div>

          <div className="mm-journal-toolbar">
            <div className="mm-journal-filters">
              {(["all", "backtest", "strategy", "trade", "note"] as JournalFilter[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`mm-journal-chip ${filter === item ? "is-active" : ""}`}
                  onClick={() => setFilter(item)}
                >
                  {filterLabel(item)}
                </button>
              ))}
            </div>

            <label className="mm-journal-search">
              <span>检索</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="按策略名、币种、标签或关键字搜索"
              />
            </label>
          </div>
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">时间线</div>
              <div className="mm-section-subtitle">回测、策略更新、交易记录和笔记按时间倒序排列。</div>
            </div>
          </div>

          <div className="mm-journal-list">
            {filteredEntries.length > 0 ? (
              filteredEntries.map((entry) => (
                <article key={entry.id} className="mm-report-card">
                  <div className="mm-journal-entry-head">
                    <div>
                      <h3>{entry.title}</h3>
                      <p>{entry.detail}</p>
                    </div>
                    <span className={`mm-badge is-${toneToColor(entry.tone)}`}>{entry.badge}</span>
                  </div>
                  <div className="mm-journal-entry-foot">
                    <span>{entry.createdAt}</span>
                    <span>{entryLabel(entry.kind)}</span>
                  </div>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy" style={{ marginTop: 14 }}>
                没有匹配的记录，试试清空筛选条件。
              </div>
            )}
          </div>
        </section>
      </div>

      <aside className="mm-journal-side">
        <section className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">复盘重点</div>
              <div className="mm-section-subtitle">直接来自结构摘要和最新回测结果。</div>
            </div>
          </div>

          <div className="mm-report-list" style={{ marginTop: 14 }}>
            {highlights.length > 0 ? (
              highlights.slice(0, 4).map((item, index) => (
                <article key={`${index}-${item}`} className="mm-report-card">
                  <h3>重点 {index + 1}</h3>
                  <p>{item}</p>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">当前还没有结构摘要可复盘。</div>
            )}
          </div>
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">最近交易</div>
              <div className="mm-section-subtitle">展示最近一次完整回测中的交易样本。</div>
            </div>
          </div>

          <div className="mm-report-list" style={{ marginTop: 14 }}>
            {latestBacktest?.trades?.length ? (
              latestBacktest.trades.slice(-5).map((trade, index) => (
                <article key={`${trade.entry_time}-${index}`} className="mm-report-card">
                  <h3>
                    {trade.side === "short" ? "空头" : "多头"} · {trade.reason}
                  </h3>
                  <p>
                    {trade.entry_price.toFixed(2)} → {trade.exit_price.toFixed(2)}，收益{" "}
                    {trade.return_pct.toFixed(2)}%
                  </p>
                  <p style={{ marginTop: 10, opacity: 0.8 }}>
                    {formatClock(trade.entry_time)} → {formatClock(trade.exit_time)}
                  </p>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">暂时没有最近交易样本。</div>
            )}
          </div>
        </section>

        <section className="mm-panel" style={{ marginTop: 18 }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">新增笔记</div>
              <div className="mm-section-subtitle">把当下判断直接写进复盘时间线。</div>
            </div>
          </div>

          <div className="mm-journal-note-form">
            <textarea
              className="mm-journal-textarea"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="写下今天的复盘要点..."
              rows={5}
            />
            <button type="button" className="mm-primary-btn" onClick={addNote} disabled={isSaving}>
              {isSaving ? "保存中..." : "保存笔记"}
            </button>
            {noteStatus ? <div className="mm-kline-success">{noteStatus}</div> : null}
            {noteError ? <div className="mm-kline-error">{noteError}</div> : null}
          </div>

          <div className="mm-journal-note-list">
            {notes.length > 0 ? (
              notes.map((note) => (
                <article key={note.id} className="mm-journal-note">
                  <div className="mm-journal-note-meta">
                    <span>{formatClock(note.created_at ?? new Date().toISOString())}</span>
                    <span>{note.tags.includes("manual") ? "手工" : "摘要"}</span>
                  </div>
                  <h4>{note.title}</h4>
                  <p>{note.content}</p>
                  <div className="mm-journal-note-actions">
                    <button
                      type="button"
                      className="mm-secondary-btn"
                      onClick={() => void navigator.clipboard.writeText(note.content)}
                    >
                      复制
                    </button>
                    <button
                      type="button"
                      className="mm-secondary-btn"
                      onClick={() => removeNote(note.id)}
                      disabled={Boolean(deletingIds[note.id])}
                    >
                      {deletingIds[note.id] ? "删除中..." : "删除"}
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="mm-empty-copy">还没有复盘笔记。</div>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}

function buildEntries(
  strategies: StrategyInfo[],
  backtests: BacktestSummary[],
  latestBacktest: BacktestResult | null,
  notes: JournalNote[],
): JournalEntry[] {
  const backtestEntries: JournalEntry[] = backtests.map((item) => ({
    id: `backtest-${item.id}`,
    kind: "backtest",
    title: `${item.strategy_name} · ${item.market_symbol} ${item.timeframe}`,
    detail: [
      `净收益 ${formatPct(item.metrics.net_return_pct)}`,
      `胜率 ${formatPct(item.metrics.win_rate_pct)}`,
      `回撤 ${formatPct(item.metrics.max_drawdown_pct)}`,
      `交易 ${formatCount(item.metrics.trade_count)}`,
    ].join(" · "),
    createdAt: formatClock(item.created_at ?? item.end_time),
    badge: "回测",
    tone: toneFromReturn(item.metrics.net_return_pct ?? 0),
  }));

  const strategyEntries: JournalEntry[] = strategies.map((item) => ({
    id: `strategy-${item.id}`,
    kind: "strategy",
    title: item.name,
    detail: item.description ?? "策略已保存，等待进一步验证。",
    createdAt: formatClock(item.updated_at ?? item.created_at ?? new Date().toISOString()),
    badge: item.is_active ? "启用" : "停用",
    tone: item.is_active ? "green" : "orange",
  }));

  const tradeEntries: JournalEntry[] = latestBacktest
    ? latestBacktest.trades.map((trade, index) => ({
        id: `trade-${trade.entry_time}-${index}`,
        kind: "trade",
        title: `${latestBacktest.strategy_name} · ${trade.side === "short" ? "空头" : "多头"}`,
        detail: `开仓 ${trade.entry_price.toFixed(2)}，平仓 ${trade.exit_price.toFixed(2)}，收益 ${trade.return_pct.toFixed(2)}%`,
        createdAt: formatClock(trade.exit_time),
        badge: trade.reason,
        tone: trade.pnl >= 0 ? "green" : "red",
      }))
    : [];

  const noteEntries: JournalEntry[] = notes.map((note) => ({
    id: `note-${note.id}`,
    kind: "note",
    title: note.title,
    detail: note.content,
    createdAt: formatClock(note.created_at ?? new Date().toISOString()),
    badge: note.tags.includes("manual") ? "手工" : "摘要",
    tone: note.tags.includes("manual") ? "blue" : "orange",
  }));

  return [...backtestEntries, ...strategyEntries, ...tradeEntries, ...noteEntries].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

function buildSummaryText({
  highlights,
  strategies,
  backtests,
  latestBacktest,
  notes,
}: {
  highlights: string[];
  strategies: StrategyInfo[];
  backtests: BacktestSummary[];
  latestBacktest: BacktestResult | null;
  notes: JournalNote[];
}): string {
  const lines: string[] = [];
  lines.push("MarketMind 复盘摘要");
  lines.push(`生成时间: ${formatClock(new Date())}`);
  lines.push("");
  lines.push(`回测记录: ${backtests.length}`);
  lines.push(`活跃策略: ${strategies.filter((item) => item.is_active).length}`);
  lines.push(
    `最新回测: ${latestBacktest ? `${latestBacktest.strategy_name} / ${latestBacktest.market_symbol} ${latestBacktest.timeframe}` : "暂无"}`,
  );
  lines.push("");
  lines.push("结构重点:");
  highlights.slice(0, 4).forEach((item, index) => {
    lines.push(`${index + 1}. ${item}`);
  });
  lines.push("");
  lines.push("笔记:");
  notes.slice(0, 6).forEach((note, index) => {
    lines.push(`${index + 1}. ${note.content}`);
  });
  return lines.join("\n");
}

function filterLabel(value: JournalFilter): string {
  switch (value) {
    case "backtest":
      return "回测";
    case "strategy":
      return "策略";
    case "trade":
      return "交易";
    case "note":
      return "笔记";
    default:
      return "全部";
  }
}

function entryLabel(value: Exclude<JournalFilter, "all">): string {
  switch (value) {
    case "backtest":
      return "回测结果";
    case "strategy":
      return "策略事件";
    case "trade":
      return "历史交易";
    case "note":
      return "复盘笔记";
  }
}

function toneToColor(tone: JournalEntry["tone"]): "blue" | "orange" | "red" | "green" {
  return tone;
}

function toneFromReturn(value: number): JournalEntry["tone"] {
  if (value >= 10) return "green";
  if (value >= 0) return "blue";
  if (value <= -10) return "red";
  return "orange";
}

function formatPct(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "--";
  }
  return `${value.toFixed(2)}%`;
}

function formatCount(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "--";
  }
  return `${Math.round(value)}`;
}

function formatClock(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
}
