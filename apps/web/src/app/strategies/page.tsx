import { AppShell } from "@/components/app-shell";
import { StrategyManager } from "@/components/strategy-manager";
import { fetchBacktests, fetchMarkets, fetchStrategies } from "@/lib/api";

export default async function StrategiesPage() {
  const [strategies, backtests, markets] = await Promise.all([
    fetchStrategies(),
    fetchBacktests(12),
    fetchMarkets(),
  ]);

  const activeStrategies = strategies.filter((item) => item.is_active);
  const latestStrategy = strategies
    .slice()
    .sort((a, b) => toTime(b.updated_at ?? b.created_at) - toTime(a.updated_at ?? a.created_at))[0];
  const recentWinRate = averageMetric(backtests, "win_rate_pct");
  const recentReturn = averageMetric(backtests, "net_return_pct");
  const defaultEndTime = toDateTimeLocal(new Date());
  const defaultStartTime = toDateTimeLocal(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));

  return (
    <AppShell title="策略中心" subtitle="创建、编辑、保存和复制市场结构策略。">
      <section className="mm-grid" style={{ marginBottom: "18px" }}>
        <article className="mm-panel">
          <div className="mm-panel-title">当前状态</div>
          <div className="mm-empty-copy" style={{ marginTop: "14px" }}>
            策略层已经接入数据源，可以直接创建模板、启用、停用、删除，并与回测结果联动使用。
          </div>
          <div className="mm-grid-2" style={{ marginTop: "14px" }}>
            <div className="mm-stat">
              <span>策略总数</span>
              <strong>{strategies.length}</strong>
              <em>可用于复用和回测</em>
            </div>
            <div className="mm-stat">
              <span>启用中</span>
              <strong>{activeStrategies.length}</strong>
              <em>可直接参与回测</em>
            </div>
            <div className="mm-stat">
              <span>最近回测</span>
              <strong>{backtests.length}</strong>
              <em>最近 12 条结果</em>
            </div>
            <div className="mm-stat">
              <span>平均胜率</span>
              <strong>{formatMetric(recentWinRate)}%</strong>
              <em>基于最近回测</em>
            </div>
            <div className="mm-stat">
              <span>平均收益</span>
              <strong>{formatMetric(recentReturn)}%</strong>
              <em>基于最近回测</em>
            </div>
          </div>
          <div className="mm-stat-hint" style={{ marginTop: "12px" }}>
            {latestStrategy
              ? `最近更新：${latestStrategy.name}，${formatDate(latestStrategy.updated_at ?? latestStrategy.created_at)}`
              : "当前还没有可展示的策略记录，可以先创建一个模板。"}
          </div>
        </article>

        <article className="mm-panel">
          <div className="mm-panel-title">开发路线</div>
          <ol className="mm-settings-list" style={{ marginTop: "14px", paddingLeft: "18px" }}>
            <li style={{ marginBottom: "10px" }}>策略模板已经接入，后续可以继续扩展 DSL 编辑器和参数分层。</li>
            <li style={{ marginBottom: "10px" }}>策略状态已支持启用、停用和删除，后续可补充版本管理和对比。</li>
            <li style={{ marginBottom: "10px" }}>策略与回测已经联动，可以直接带入历史数据验证效果。</li>
          </ol>
        </article>
      </section>

      <StrategyManager
        initialStrategies={strategies}
        markets={markets}
        recentBacktests={backtests}
        defaultStartTime={defaultStartTime}
        defaultEndTime={defaultEndTime}
      />

      <section className="mm-grid" style={{ marginTop: "18px" }}>
        <article className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">最近回测联动</div>
              <div className="mm-section-subtitle">直接查看最近结果，确认策略是不是值得继续迭代。</div>
            </div>
          </div>
          <div className="mm-report-list" style={{ marginTop: "14px" }}>
            {backtests.length > 0 ? (
              backtests.slice(0, 5).map((item) => (
                <article key={item.id} className="mm-report-card">
                  <h3>
                    {item.strategy_name} · {item.market_symbol} {item.timeframe}
                  </h3>
                  <p>
                    收益 {formatMetric(item.metrics.net_return_pct)}% · 回撤 {formatMetric(item.metrics.max_drawdown_pct)}%
                  </p>
                  <p>
                    胜率 {formatMetric(item.metrics.win_rate_pct)}% · 交易数 {formatMetric(item.metrics.trade_count)}
                  </p>
                </article>
              ))
            ) : (
              <article className="mm-report-card">
                <h3>暂无回测记录</h3>
                <p>先跑一次回测，结果会自动回流到这里。</p>
              </article>
            )}
          </div>
        </article>

        <article className="mm-panel">
          <div className="mm-section-head">
            <div>
              <div className="mm-section-title">能力状态</div>
              <div className="mm-section-subtitle">这里明确标出哪些模块已经可用，哪些还在下一步开发中。</div>
            </div>
          </div>
          <div className="mm-grid-2" style={{ marginTop: "14px" }}>
            <div className="mm-status-card is-ok">
              <div className="mm-status-card-top">
                <span>DSL 编辑</span>
                <span className="mm-status-pill is-ok">待扩展</span>
              </div>
              <strong>已接入基础模板</strong>
              <p>当前可先用表单生成策略骨架，后续再补完整编辑器。</p>
            </div>
            <div className="mm-status-card is-ok">
              <div className="mm-status-card-top">
                <span>策略校验</span>
                <span className="mm-status-pill is-ok">待扩展</span>
              </div>
              <strong>已有 API 入口</strong>
              <p>可以继续补规则合法性检查、版本差异和保存前预览。</p>
            </div>
            <div className="mm-status-card is-ok">
              <div className="mm-status-card-top">
                <span>版本管理</span>
                <span className="mm-status-pill is-ok">待扩展</span>
              </div>
              <strong>可继续深化</strong>
              <p>支持复制后再改，下一步适合做分支、回滚和对比。</p>
            </div>
            <div className="mm-status-card is-ok">
              <div className="mm-status-card-top">
                <span>回测联动</span>
                <span className="mm-status-pill is-ok">已接入</span>
              </div>
              <strong>可以直接跑</strong>
              <p>策略已经和回测接口打通，可在回测页或这里直接验证效果。</p>
            </div>
          </div>
          <div className="mm-stat-hint" style={{ marginTop: "12px" }}>
            {strategies.length > 0
              ? `当前已有 ${strategies.length} 条策略，可以直接在下方模板基础上继续完善。`
              : "当前没有策略数据，建议先创建一个模板再继续验证。"}
          </div>
        </article>
      </section>
    </AppShell>
  );
}

function toTime(value: string | null | undefined): number {
  if (!value) {
    return 0;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function averageMetric(items: Array<{ metrics: Record<string, number> }>, key: string): number {
  if (items.length === 0) {
    return 0;
  }
  const total = items.reduce((sum, item) => sum + (item.metrics[key] ?? 0), 0);
  return total / items.length;
}

function formatMetric(value: number | undefined): string {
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

function toDateTimeLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}
