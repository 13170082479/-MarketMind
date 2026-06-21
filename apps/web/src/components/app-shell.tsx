"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type NavigationItem = {
  href: string;
  label: string;
};

const navigation: NavigationItem[] = [
  { href: "/", label: "总览" },
  { href: "/trade", label: "交易终端" },
  { href: "/scan", label: "市场扫描" },
  { href: "/analysis", label: "市场分析" },
  { href: "/strategies", label: "策略中心" },
  { href: "/backtest", label: "回测中心" },
  { href: "/journal", label: "复盘中心" },
  { href: "/settings", label: "设置" },
];

export function AppShell({
  currentMarket = "BTC / USDT",
  timeframe = "15m",
  title,
  subtitle,
  children,
}: {
  currentMarket?: string;
  timeframe?: string;
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="mm-app-shell">
      <aside className="mm-sidebar">
        <div className="mm-sidebar-top">
          <div className="mm-logo-row">
            <div className="mm-logo-mark">M</div>
            <div>
              <div className="mm-logo-title">MarketMind</div>
              <div className="mm-logo-subtitle">Understand People, Not Prices.</div>
            </div>
          </div>

          <div className="mm-market-selector">
            <div className="mm-market-selector-label">当前市场</div>
            <button className="mm-market-selector-button" type="button">
              <span>{currentMarket}</span>
              <span className="mm-caret">▾</span>
            </button>
            <div className="mm-market-selector-meta">
              {timeframe} · Binance · market structure first
            </div>
          </div>
        </div>

        <nav className="mm-sidebar-nav" aria-label="主导航">
          {navigation.map((item) => (
            item.href === "/trade" ? (
              <a
                key={item.href}
                href={item.href}
                className={`mm-sidebar-nav-item ${isActivePath(pathname, item.href) ? "is-active" : ""}`}
                aria-current={isActivePath(pathname, item.href) ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  window.location.assign(item.href);
                }}
              >
                <span className="mm-nav-dot" />
                <span>{item.label}</span>
              </a>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={`mm-sidebar-nav-item ${isActivePath(pathname, item.href) ? "is-active" : ""}`}
                aria-current={isActivePath(pathname, item.href) ? "page" : undefined}
              >
                <span className="mm-nav-dot" />
                <span>{item.label}</span>
              </Link>
            )
          ))}
        </nav>

        <div className="mm-sidebar-footer">
          <div className="mm-user-card">
            <div className="mm-user-avatar">T</div>
            <div className="mm-user-copy">
              <div className="mm-user-name">TraderMind</div>
              <div className="mm-user-role">Pro Account</div>
            </div>
          </div>

          <div className="mm-account-summary">
            <div className="mm-account-label">账户状态</div>
            <div className="mm-account-value">10,000.00 USDT</div>
            <div className="mm-account-hint">模拟账户已启用</div>
          </div>
        </div>
      </aside>

      <div className="mm-workspace">
        <header className="mm-topbar">
          <div className="mm-topbar-left">
            <div className="mm-topbar-market">{currentMarket}</div>
            <div className="mm-topbar-pills" aria-label="时间周期">
              <span className={`mm-topbar-pill ${timeframe === "15m" ? "is-active" : ""}`}>15m</span>
              <span className={`mm-topbar-pill ${timeframe === "1h" ? "is-active" : ""}`}>1h</span>
              <span className={`mm-topbar-pill ${timeframe === "4h" ? "is-active" : ""}`}>4h</span>
              <span className={`mm-topbar-pill ${timeframe === "1d" ? "is-active" : ""}`}>1d</span>
            </div>
          </div>

          <div className="mm-topbar-right">
            <Link href="/scan" className="mm-topbar-search" aria-label="搜索币种 / 策略 / 交易">
              <span className="mm-search-icon">⌕</span>
              <span>搜索币种 / 策略 / 交易</span>
            </Link>
            <Link href="/journal" className="mm-icon-button" aria-label="通知中心">
              ⌁
            </Link>
            <Link href="/settings" className="mm-icon-button" aria-label="主题切换">
              ◐
            </Link>
            <Link href="/strategies" className="mm-icon-button" aria-label="更多操作">
              ⌗
            </Link>
            <Link href="/trade" className="mm-avatar-button" aria-label="用户头像">
              T
            </Link>
          </div>
        </header>

        {title ? (
          <section className="mm-page-heading">
            <div>
              <div className="mm-page-heading-kicker">Market Structure Analysis Platform</div>
              <h1 className="mm-page-heading-title">{title}</h1>
              {subtitle ? <p className="mm-page-heading-subtitle">{subtitle}</p> : null}
            </div>
          </section>
        ) : null}

        <main className="mm-main">{children}</main>
      </div>
    </div>
  );
}

function isActivePath(pathname: string | null, href: string): boolean {
  if (!pathname) {
    return false;
  }
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
