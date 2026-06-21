"use client";

import { useMemo, useState, type FormEvent } from "react";

import {
  createStrategy,
  deleteStrategy,
  duplicateStrategy,
  fetchStrategy,
  runBacktest,
  updateStrategy,
  updateStrategyStatus,
  type BacktestResult,
  type BacktestSummary,
  type MarketInfo,
  type StrategyInfo,
} from "@/lib/api";

type StrategyTemplate = {
  name: string;
  description: string;
  rule_json: Record<string, unknown>;
};

type StrategyManagerProps = {
  initialStrategies: StrategyInfo[];
  markets: MarketInfo[];
  recentBacktests: BacktestSummary[];
  defaultStartTime: string;
  defaultEndTime: string;
};

const PRESET_TEMPLATES: StrategyTemplate[] = [
  {
    name: "ABC Pullback Long",
    description: "A/B/C 回调结构，回调约 1/3 范围，再配合量能验证进场信号。",
    rule_json: {
      signal_type: "abc_pullback_long",
      lookback_bars: 40,
      volume_window: 20,
      entry_score: 70,
      volume_multiplier: 1.3,
      retracement_min_ratio: 0.28,
      retracement_max_ratio: 0.38,
      entry_reclaim_ratio: 0.33,
      wick_ratio_min: 0.25,
      stop_buffer_pct: 0.8,
      max_hold_bars: 40,
      position_size_pct: 20.0,
      position_side: "long",
    },
  },
  {
    name: "Trend Follower Core",
    description: "基于 trend_follower 信号的基础结构策略。",
    rule_json: {
      signal_type: "trend_follower",
      entry_score: 70,
      exit_score: 45,
      take_profit_pct: 2.0,
      stop_loss_pct: 1.0,
      position_size_pct: 20.0,
      position_side: "long",
    },
  },
  {
    name: "Mean Reversion Bounce",
    description: "基于 mean_reversion 信号的均值回归策略。",
    rule_json: {
      signal_type: "mean_reversion",
      entry_score: 75,
      exit_score: 50,
      take_profit_pct: 1.8,
      stop_loss_pct: 0.9,
      position_size_pct: 18.0,
      position_side: "long",
    },
  },
  {
    name: "Forced Flow Guard",
    description: "关注 forced_flow 信号强度的风控型策略。",
    rule_json: {
      signal_type: "forced_flow",
      entry_score: 80,
      exit_score: 55,
      take_profit_pct: 1.5,
      stop_loss_pct: 0.8,
      position_size_pct: 15.0,
      position_side: "long",
    },
  },
  {
    name: "Range Compression Breakout",
    description: "关注震荡收敛后突破的趋势策略。",
    rule_json: {
      signal_type: "trend_follower",
      entry_score: 78,
      exit_score: 52,
      take_profit_pct: 2.5,
      stop_loss_pct: 1.1,
      position_size_pct: 22.0,
      position_side: "long",
    },
  },
];

export function StrategyManager({
  initialStrategies,
  markets,
  recentBacktests,
  defaultStartTime,
  defaultEndTime,
}: StrategyManagerProps) {
  const [strategies, setStrategies] = useState(initialStrategies);
  const [name, setName] = useState("Custom Momentum Guard");
  const [description, setDescription] = useState("手动创建的结构策略模板。");
  const [signalType, setSignalType] = useState("trend_follower");
  const [entryScore, setEntryScore] = useState("72");
  const [exitScore, setExitScore] = useState("46");
  const [takeProfitPct, setTakeProfitPct] = useState("2.0");
  const [stopLossPct, setStopLossPct] = useState("1.0");
  const [positionSizePct, setPositionSizePct] = useState("20.0");
  const [positionSide, setPositionSide] = useState("long");
  const [lookbackBars, setLookbackBars] = useState("40");
  const [volumeWindow, setVolumeWindow] = useState("20");
  const [volumeMultiplier, setVolumeMultiplier] = useState("1.3");
  const [retracementMinRatio, setRetracementMinRatio] = useState("0.28");
  const [retracementMaxRatio, setRetracementMaxRatio] = useState("0.38");
  const [entryReclaimRatio, setEntryReclaimRatio] = useState("0.33");
  const [wickRatioMin, setWickRatioMin] = useState("0.25");
  const [stopBufferPct, setStopBufferPct] = useState("0.8");
  const [maxHoldBars, setMaxHoldBars] = useState("40");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [quickStrategyId, setQuickStrategyId] = useState(String(initialStrategies[0]?.id ?? ""));
  const [quickMarketId, setQuickMarketId] = useState(String(markets[0]?.id ?? ""));
  const [quickStartTime, setQuickStartTime] = useState(defaultStartTime);
  const [quickEndTime, setQuickEndTime] = useState(defaultEndTime);
  const [quickInitialCapital, setQuickInitialCapital] = useState("10000");
  const [quickResult, setQuickResult] = useState<BacktestResult | null>(null);
  const [quickRunError, setQuickRunError] = useState("");
  const [quickRunning, setQuickRunning] = useState(false);

  const [selectedStrategyId, setSelectedStrategyId] = useState<number | null>(initialStrategies[0]?.id ?? null);
  const [selectedStrategyDetail, setSelectedStrategyDetail] = useState<StrategyInfo | null>(initialStrategies[0] ?? null);
  const [strategyDetailLoading, setStrategyDetailLoading] = useState(false);
  const [strategyDetailError, setStrategyDetailError] = useState("");
  const [editingStrategyId, setEditingStrategyId] = useState<number | null>(null);

  const selectedQuickStrategy = useMemo(
    () => strategies.find((item) => String(item.id) === quickStrategyId) ?? null,
    [strategies, quickStrategyId],
  );
  const selectedQuickMarket = useMemo(
    () => markets.find((item) => String(item.id) === quickMarketId) ?? null,
    [markets, quickMarketId],
  );
  const selectedStrategyBacktests = useMemo(
    () => recentBacktests.filter((item) => item.strategy_id === selectedStrategyDetail?.id),
    [recentBacktests, selectedStrategyDetail?.id],
  );

  const isEditingStrategy = editingStrategyId !== null;

  async function openStrategyDetail(strategy: StrategyInfo) {
    setSelectedStrategyId(strategy.id);
    setStrategyDetailLoading(true);
    setStrategyDetailError("");
    try {
      const detail = await fetchStrategy(strategy.id);
      setSelectedStrategyDetail(detail ?? strategy);
    } catch {
      setSelectedStrategyDetail(strategy);
      setStrategyDetailError("查看详情时发生错误，已回退到本地缓存数据。");
    } finally {
      setStrategyDetailLoading(false);
    }
  }

  function closeStrategyDetail() {
    setSelectedStrategyId(null);
    setSelectedStrategyDetail(null);
    setStrategyDetailError("");
  }

  function applyStrategyToForm(strategy: StrategyInfo) {
    const rule = strategy.rule_json ?? {};
    setName(strategy.name);
    setDescription(strategy.description ?? "");
    setSignalType(typeof rule.signal_type === "string" ? rule.signal_type : "trend_follower");
    setEntryScore(stringifyRuleNumber(rule.entry_score, "72"));
    setExitScore(stringifyRuleNumber(rule.exit_score, "46"));
    setTakeProfitPct(stringifyRuleNumber(rule.take_profit_pct, "2.0"));
    setStopLossPct(stringifyRuleNumber(rule.stop_loss_pct, "1.0"));
    setPositionSizePct(stringifyRuleNumber(rule.position_size_pct, "20.0"));
    setPositionSide(rule.position_side === "short" ? "short" : "long");
    setLookbackBars(stringifyRuleNumber(rule.lookback_bars, "40"));
    setVolumeWindow(stringifyRuleNumber(rule.volume_window, "20"));
    setVolumeMultiplier(stringifyRuleNumber(rule.volume_multiplier, "1.3"));
    setRetracementMinRatio(stringifyRuleNumber(rule.retracement_min_ratio, "0.28"));
    setRetracementMaxRatio(stringifyRuleNumber(rule.retracement_max_ratio, "0.38"));
    setEntryReclaimRatio(stringifyRuleNumber(rule.entry_reclaim_ratio, "0.33"));
    setWickRatioMin(stringifyRuleNumber(rule.wick_ratio_min, "0.25"));
    setStopBufferPct(stringifyRuleNumber(rule.stop_buffer_pct, "0.8"));
    setMaxHoldBars(stringifyRuleNumber(rule.max_hold_bars, "40"));
  }

  async function handleEdit(strategy: StrategyInfo) {
    setEditingStrategyId(strategy.id);
    setSelectedStrategyId(strategy.id);
    setMessage("");
    setError("");
    applyStrategyToForm(strategy);
    await openStrategyDetail(strategy);
  }

  function cancelEdit() {
    setEditingStrategyId(null);
    setName("Custom Momentum Guard");
    setDescription("手动创建的结构策略模板。");
    setSignalType("trend_follower");
    setEntryScore("72");
    setExitScore("46");
    setTakeProfitPct("2.0");
    setStopLossPct("1.0");
    setPositionSizePct("20.0");
    setPositionSide("long");
    setLookbackBars("40");
    setVolumeWindow("20");
    setVolumeMultiplier("1.3");
    setRetracementMinRatio("0.28");
    setRetracementMaxRatio("0.38");
    setEntryReclaimRatio("0.33");
    setWickRatioMin("0.25");
    setStopBufferPct("0.8");
    setMaxHoldBars("40");
  }

  async function handleDuplicate(strategy: StrategyInfo) {
    setError("");
    setMessage("");
    try {
      const duplicated = await duplicateStrategy(strategy.id);
      setStrategies((current) => [duplicated, ...current]);
      setSelectedStrategyId(duplicated.id);
      setSelectedStrategyDetail(duplicated);
      setMessage(`已复制：${duplicated.name}`);
    } catch {
      setError("复制策略失败。");
    }
  }

  async function createTemplateStrategy(template: StrategyTemplate) {
    setIsSubmitting(true);
    setError("");
    setMessage("");

    try {
      const data = await createStrategy({
        name: template.name,
        description: template.description,
        rule_json: template.rule_json,
        is_active: true,
      });
      setStrategies((current) => [data, ...current.filter((item) => item.name !== data.name)]);
      setSelectedStrategyId(data.id);
      setSelectedStrategyDetail(data);
      setMessage(`已创建策略：${data.name}`);
    } catch (submitError) {
      const text = submitError instanceof Error ? submitError.message : "创建策略失败";
      if (text.includes("already exists")) {
        setMessage("该策略已存在，已跳过重复创建。");
        setError("");
      } else {
        setError(text);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCustomSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      name,
      description,
      rule_json: {
        signal_type: signalType,
        entry_score: Number(entryScore),
        exit_score: Number(exitScore),
        take_profit_pct: Number(takeProfitPct),
        stop_loss_pct: Number(stopLossPct),
        position_size_pct: Number(positionSizePct),
        position_side: positionSide,
        ...(signalType === "abc_pullback_long"
          ? {
              lookback_bars: Number(lookbackBars),
              volume_window: Number(volumeWindow),
              volume_multiplier: Number(volumeMultiplier),
              retracement_min_ratio: Number(retracementMinRatio),
              retracement_max_ratio: Number(retracementMaxRatio),
              entry_reclaim_ratio: Number(entryReclaimRatio),
              wick_ratio_min: Number(wickRatioMin),
              stop_buffer_pct: Number(stopBufferPct),
              max_hold_bars: Number(maxHoldBars),
            }
          : {}),
      },
    };

    if (editingStrategyId !== null) {
      setIsSubmitting(true);
      setError("");
      setMessage("");
      try {
        const updated = await updateStrategy(editingStrategyId, { ...payload, is_active: selectedStrategyDetail?.is_active });
        setStrategies((current) => current.map((item) => (item.id === updated.id ? updated : item)));
        setSelectedStrategyDetail(updated);
        setMessage(`已更新策略：${updated.name}`);
        setEditingStrategyId(null);
      } catch (submitError) {
        const text = submitError instanceof Error ? submitError.message : "更新策略失败";
        setError(text);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    await createTemplateStrategy(payload);
  }

  async function handleToggle(strategy: StrategyInfo) {
    setError("");
    setMessage("");
    try {
      const updated = await updateStrategyStatus(strategy.id, !strategy.is_active);
      setStrategies((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedStrategyDetail((current) => (current?.id === updated.id ? updated : current));
      setMessage(updated.is_active ? `已启用：${updated.name}` : `已停用：${updated.name}`);
    } catch {
      setError("更新策略状态失败。");
    }
  }

  async function handleDelete(strategy: StrategyInfo) {
    setError("");
    setMessage("");
    try {
      await deleteStrategy(strategy.id);
      setStrategies((current) => current.filter((item) => item.id !== strategy.id));
      if (selectedStrategyId === strategy.id) {
        closeStrategyDetail();
      }
      setMessage(`已删除：${strategy.name}`);
    } catch {
      setError("删除策略失败，可能已经被回测结果引用。");
    }
  }

  async function runQuickBacktest() {
    setQuickRunning(true);
    setQuickRunError("");
    setQuickResult(null);

    try {
      if (!quickStrategyId || !quickMarketId) {
        throw new Error("请选择策略和市场。");
      }

      const start = new Date(quickStartTime);
      const end = new Date(quickEndTime);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        throw new Error("回测时间范围无效。");
      }

      const result = await runBacktest({
        strategy_id: Number(quickStrategyId),
        market_id: Number(quickMarketId),
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        initial_capital: Number(quickInitialCapital),
      });
      setQuickResult(result);
      setMessage(`回测完成：${result.strategy_name} · ${result.market_symbol} ${result.timeframe}`);
    } catch (submitError) {
      setQuickRunError(submitError instanceof Error ? submitError.message : "回测执行失败");
    } finally {
      setQuickRunning(false);
    }
  }

  return (
    <section className="mm-panel" style={{ marginBottom: "18px" }}>
      <div className="mm-section-head">
        <div>
          <div className="mm-section-title">常用策略模板</div>
          <div className="mm-section-subtitle">一键创建几个常用的结构策略，也可以自定义新策略。</div>
        </div>
      </div>

      <div className="mm-template-grid">
        {PRESET_TEMPLATES.map((template) => (
          <article key={template.name} className="mm-report-card">
            <h3>{template.name}</h3>
            <p>{template.description}</p>
            <p style={{ marginTop: "10px" }}>{JSON.stringify(template.rule_json)}</p>
            <button
              type="button"
              className="mm-template-button"
              disabled={isSubmitting}
              onClick={() => void createTemplateStrategy(template)}
            >
              创建此模板
            </button>
          </article>
        ))}
      </div>

      <div className="mm-section-head" style={{ marginTop: "18px" }}>
        <div>
          <div className="mm-section-title">自定义创建</div>
          <div className="mm-section-subtitle">快速生成一条可回测的策略记录。</div>
        </div>
      </div>

      <form className="mm-strategy-form" onSubmit={handleCustomSubmit}>
        <label className="mm-backtest-field">
          <span>名称</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>描述</span>
          <input value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>信号类型</span>
          <select value={signalType} onChange={(event) => setSignalType(event.target.value)}>
            <option value="trend_follower">trend_follower</option>
            <option value="mean_reversion">mean_reversion</option>
            <option value="forced_flow">forced_flow</option>
            <option value="sideline_flow">sideline_flow</option>
            <option value="abc_pullback_long">abc_pullback_long</option>
          </select>
        </label>
        <label className="mm-backtest-field">
          <span>开仓分数</span>
          <input type="number" value={entryScore} onChange={(event) => setEntryScore(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>平仓分数</span>
          <input type="number" value={exitScore} onChange={(event) => setExitScore(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>止盈 %</span>
          <input type="number" value={takeProfitPct} onChange={(event) => setTakeProfitPct(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>止损 %</span>
          <input type="number" value={stopLossPct} onChange={(event) => setStopLossPct(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>仓位 %</span>
          <input type="number" value={positionSizePct} onChange={(event) => setPositionSizePct(event.target.value)} />
        </label>
        <label className="mm-backtest-field">
          <span>方向</span>
          <select value={positionSide} onChange={(event) => setPositionSide(event.target.value)}>
            <option value="long">long</option>
            <option value="short">short</option>
          </select>
        </label>

        {signalType === "abc_pullback_long" ? (
          <>
            <div className="mm-stat" style={{ gridColumn: "1 / -1" }}>
              <span>ABC 规则说明</span>
              <strong>A = 启动点，B = 阶段高点，C = 回调低点</strong>
              <em>回撤比 = (B - C) / (B - A)，入场通常要求 1/3 左右，再叠加放量和上影线确认。</em>
            </div>
            <label className="mm-backtest-field">
              <span>回看K线</span>
              <input type="number" min="8" value={lookbackBars} onChange={(event) => setLookbackBars(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>成交量窗口</span>
              <input type="number" min="3" value={volumeWindow} onChange={(event) => setVolumeWindow(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>放量倍数</span>
              <input type="number" step="0.1" value={volumeMultiplier} onChange={(event) => setVolumeMultiplier(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>回撤最小比</span>
              <input type="number" step="0.01" value={retracementMinRatio} onChange={(event) => setRetracementMinRatio(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>回撤最大比</span>
              <input type="number" step="0.01" value={retracementMaxRatio} onChange={(event) => setRetracementMaxRatio(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>回抽确认比</span>
              <input type="number" step="0.01" value={entryReclaimRatio} onChange={(event) => setEntryReclaimRatio(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>上影线最小比</span>
              <input type="number" step="0.01" value={wickRatioMin} onChange={(event) => setWickRatioMin(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>止损缓冲 %</span>
              <input type="number" step="0.1" value={stopBufferPct} onChange={(event) => setStopBufferPct(event.target.value)} />
            </label>
            <label className="mm-backtest-field">
              <span>最大持有K线</span>
              <input type="number" min="1" value={maxHoldBars} onChange={(event) => setMaxHoldBars(event.target.value)} />
            </label>
          </>
        ) : null}

        <div className="mm-strategy-actions">
          <button type="submit" className="mm-primary-btn" disabled={isSubmitting}>
            {isSubmitting ? "正在保存..." : isEditingStrategy ? "保存策略" : "创建策略"}
          </button>
          {isEditingStrategy ? (
            <button type="button" className="mm-template-button" disabled={isSubmitting} onClick={cancelEdit}>
              取消编辑
            </button>
          ) : null}
          {message ? <div className="mm-stat-hint">{message}</div> : null}
          {error ? <div className="mm-kline-error">{error}</div> : null}
        </div>
      </form>

      <div style={{ marginTop: "18px" }}>
        <div className="mm-panel-title">当前策略列表</div>
        <div className="mm-report-list" style={{ marginTop: "12px" }}>
          {strategies.map((strategy) => (
            <article key={strategy.id} className="mm-report-card">
              <h3>{strategy.name}</h3>
              <p>{strategy.description ?? "暂无描述"}</p>
              <p>状态：{strategy.is_active ? "启用" : "停用"}</p>
              <p>规则: {Object.keys(strategy.rule_json).length > 0 ? JSON.stringify(strategy.rule_json) : "空规则"}</p>
              <div className="mm-strategy-actions-inline">
                <button
                  type="button"
                  className="mm-template-button"
                  disabled={isSubmitting || quickRunning}
                  onClick={() => void openStrategyDetail(strategy)}
                >
                  查看
                </button>
                <button
                  type="button"
                  className="mm-template-button"
                  disabled={isSubmitting || quickRunning}
                  onClick={() => void handleEdit(strategy)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="mm-template-button"
                  disabled={isSubmitting || quickRunning}
                  onClick={() => void handleDuplicate(strategy)}
                >
                  复制
                </button>
                <button
                  type="button"
                  className="mm-template-button"
                  disabled={isSubmitting || quickRunning}
                  onClick={() => void handleToggle(strategy)}
                >
                  {strategy.is_active ? "停用" : "启用"}
                </button>
                <button
                  type="button"
                  className="mm-template-button is-danger"
                  disabled={isSubmitting || quickRunning}
                  onClick={() => void handleDelete(strategy)}
                >
                  删除
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      {selectedStrategyDetail ? (
        <section className="mm-panel" style={{ marginTop: "18px" }}>
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">策略详情</div>
              <div className="mm-section-subtitle">先看清规则，再决定是否继续迭代、回测或停用。</div>
            </div>
            <button type="button" className="mm-template-button" onClick={closeStrategyDetail}>
              关闭
            </button>
          </div>

          {strategyDetailLoading ? <div className="mm-empty-copy" style={{ marginTop: "14px" }}>正在加载策略详情...</div> : null}
          {strategyDetailError ? <div className="mm-kline-error" style={{ marginTop: "14px" }}>{strategyDetailError}</div> : null}

          <div className="mm-grid" style={{ marginTop: "14px" }}>
            <article className="mm-report-card">
              <h3>{selectedStrategyDetail.name}</h3>
              <p>{selectedStrategyDetail.description ?? "暂无描述"}</p>
              <p>状态：{selectedStrategyDetail.is_active ? "启用" : "停用"}</p>
              <p>创建时间：{formatDate(selectedStrategyDetail.created_at)}</p>
              <p>更新时间：{formatDate(selectedStrategyDetail.updated_at)}</p>
            </article>

            <article className="mm-report-card">
              <h3>规则内容</h3>
              <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
                {JSON.stringify(selectedStrategyDetail.rule_json, null, 2)}
              </pre>
            </article>
          </div>

          <div className="mm-grid-2" style={{ marginTop: "14px" }}>
            <div className="mm-stat">
              <span>关联回测</span>
              <strong>{selectedStrategyBacktests.length}</strong>
              <em>最近回测记录中命中的数量</em>
            </div>
            <div className="mm-stat">
              <span>平均收益</span>
              <strong>{formatMetric(averageBacktestMetric(selectedStrategyBacktests, "net_return_pct"))}%</strong>
              <em>基于该策略的历史回测</em>
            </div>
            <div className="mm-stat">
              <span>平均胜率</span>
              <strong>{formatMetric(averageBacktestMetric(selectedStrategyBacktests, "win_rate_pct"))}%</strong>
              <em>用于快速判断策略状态</em>
            </div>
            <div className="mm-stat">
              <span>平均回撤</span>
              <strong>{formatMetric(averageBacktestMetric(selectedStrategyBacktests, "max_drawdown_pct"))}%</strong>
              <em>越低通常越稳</em>
            </div>
          </div>

          <div style={{ marginTop: "14px" }}>
            <div className="mm-panel-title">最近关联回测</div>
            <div className="mm-report-list" style={{ marginTop: "12px" }}>
              {selectedStrategyBacktests.length > 0 ? (
                selectedStrategyBacktests.slice(0, 3).map((item) => (
                  <article key={item.id} className="mm-report-card">
                    <h3>
                      {item.market_symbol} · {item.timeframe}
                    </h3>
                    <p>
                      收益 {formatMetric(item.metrics.net_return_pct)}% · 胜率 {formatMetric(item.metrics.win_rate_pct)}%
                    </p>
                    <p>
                      回撤 {formatMetric(item.metrics.max_drawdown_pct)}% · 交易 {formatMetric(item.metrics.trade_count)}
                    </p>
                  </article>
                ))
              ) : (
                <article className="mm-report-card">
                  <h3>暂无关联回测</h3>
                  <p>先把这条策略跑一次回测，这里就会开始有可追踪的结果。</p>
                </article>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <section className="mm-panel" style={{ marginTop: "18px" }}>
        <div className="mm-section-head">
          <div>
            <div className="mm-section-title">一键回测</div>
            <div className="mm-section-subtitle">在策略中心直接跑历史验证，省掉来回切页。</div>
          </div>
        </div>

        <div className="mm-backtest-form">
          <label className="mm-backtest-field">
            <span>策略</span>
            <select value={quickStrategyId} onChange={(event) => setQuickStrategyId(event.target.value)}>
              {strategies.length === 0 ? <option value="">暂无策略</option> : null}
              {strategies.map((strategy) => (
                <option key={strategy.id} value={strategy.id}>
                  {strategy.name}
                </option>
              ))}
            </select>
          </label>

          <label className="mm-backtest-field">
            <span>市场</span>
            <select value={quickMarketId} onChange={(event) => setQuickMarketId(event.target.value)}>
              {markets.length === 0 ? <option value="">暂无市场</option> : null}
              {markets.map((market) => (
                <option key={market.id} value={market.id}>
                  {market.symbol} · {market.timeframe}
                </option>
              ))}
            </select>
          </label>

          <label className="mm-backtest-field">
            <span>开始时间</span>
            <input type="datetime-local" value={quickStartTime} onChange={(event) => setQuickStartTime(event.target.value)} />
          </label>

          <label className="mm-backtest-field">
            <span>结束时间</span>
            <input type="datetime-local" value={quickEndTime} onChange={(event) => setQuickEndTime(event.target.value)} />
          </label>

          <label className="mm-backtest-field">
            <span>初始资金</span>
            <input
              type="number"
              min="1"
              step="100"
              value={quickInitialCapital}
              onChange={(event) => setQuickInitialCapital(event.target.value)}
            />
          </label>

          <div className="mm-backtest-actions">
            <button type="button" className="mm-primary-btn" onClick={runQuickBacktest} disabled={quickRunning}>
              {quickRunning ? "正在回测..." : "开始回测"}
            </button>
            {selectedQuickStrategy && selectedQuickMarket ? (
              <div className="mm-empty-copy">
                当前组合: {selectedQuickStrategy.name} · {selectedQuickMarket.symbol} {selectedQuickMarket.timeframe}
              </div>
            ) : null}
          </div>
        </div>

        {quickRunError ? (
          <div className="mm-kline-error" style={{ marginTop: "14px" }}>
            {quickRunError}
          </div>
        ) : null}

        {quickResult ? (
          <div className="mm-backtest-result" style={{ marginTop: "16px" }}>
            <div className="mm-grid-2">
              <div className="mm-stat">
                <span>净收益</span>
                <strong>{formatMetric(quickResult.metrics.net_return_pct)}%</strong>
                <em>回测结束权益: {formatCurrency(quickResult.metrics.ending_equity)}</em>
              </div>
              <div className="mm-stat">
                <span>最大回撤</span>
                <strong>{formatMetric(quickResult.metrics.max_drawdown_pct)}%</strong>
                <em>稳定性指标</em>
              </div>
              <div className="mm-stat">
                <span>胜率</span>
                <strong>{formatMetric(quickResult.metrics.win_rate_pct)}%</strong>
                <em>交易次数: {Math.round(quickResult.metrics.trade_count ?? 0)}</em>
              </div>
              <div className="mm-stat">
                <span>Profit Factor</span>
                <strong>{formatMetric(quickResult.metrics.profit_factor)}</strong>
                <em>越高越好</em>
              </div>
            </div>

            <div className="mm-report-list" style={{ marginTop: "16px" }}>
              <article className="mm-report-card">
                <h3>配置摘要</h3>
                <p>{JSON.stringify(quickResult.config_json)}</p>
              </article>
              <article className="mm-report-card">
                <h3>最近交易</h3>
                {quickResult.trades.length > 0 ? (
                  <div style={{ display: "grid", gap: "10px" }}>
                    {quickResult.trades.slice(0, 3).map((trade) => (
                      <div key={`${trade.entry_time}-${trade.exit_time}`} className="mm-empty-copy">
                        {trade.side} · {trade.reason} · {formatMetric(trade.return_pct)}%
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>本次回测没有生成交易。</p>
                )}
              </article>
            </div>
          </div>
        ) : null}

        {recentBacktests.length > 0 ? (
          <div style={{ marginTop: "18px" }}>
            <div className="mm-panel-title">最近回测参考</div>
            <div className="mm-report-list" style={{ marginTop: "12px" }}>
              {recentBacktests.slice(0, 3).map((item) => (
                <article key={item.id} className="mm-report-card">
                  <h3>{item.strategy_name}</h3>
                  <p>
                    {item.market_symbol} · {item.timeframe}
                  </p>
                  <p style={{ marginTop: "10px" }}>
                    净收益 {formatMetric(item.metrics.net_return_pct)}% · 胜率 {formatMetric(item.metrics.win_rate_pct)}%
                  </p>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </section>
  );
}

function formatMetric(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0.00";
  }
  return value.toFixed(2);
}

function formatCurrency(value: number | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0.00";
  }
  return value.toFixed(2);
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "未知时间";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "未知时间";
  }
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function stringifyRuleNumber(value: unknown, fallback: string): string {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return String(value);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  return fallback;
}

function averageBacktestMetric(items: BacktestSummary[], key: string): number {
  if (items.length === 0) {
    return 0;
  }
  const total = items.reduce((sum, item) => sum + (item.metrics[key] ?? 0), 0);
  return total / items.length;
}
