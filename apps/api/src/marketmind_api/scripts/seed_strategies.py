from __future__ import annotations

import json

from marketmind_api.db.init import create_all_tables
from marketmind_api.db.session import SessionLocal
from marketmind_api.models.strategy import Strategy


def main() -> None:
    create_all_tables()
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    default_rules = [
        {
            "name": "Trend Follower Core",
            "description": "Basic trend-following strategy built on trend_follower signals.",
            "rule_json": {
                "signal_type": "trend_follower",
                "entry_score": 70,
                "exit_score": 45,
                "take_profit_pct": 2.0,
                "stop_loss_pct": 1.0,
                "position_size_pct": 20.0,
                "position_side": "long",
            },
        },
        {
            "name": "Mean Reversion Bounce",
            "description": "Mean-reversion strategy built on mean_reversion signals.",
            "rule_json": {
                "signal_type": "mean_reversion",
                "entry_score": 75,
                "exit_score": 50,
                "take_profit_pct": 1.8,
                "stop_loss_pct": 0.9,
                "position_size_pct": 18.0,
                "position_side": "long",
            },
        },
        {
            "name": "Forced Flow Guard",
            "description": "Risk-control style strategy focused on forced_flow pressure.",
            "rule_json": {
                "signal_type": "forced_flow",
                "entry_score": 80,
                "exit_score": 55,
                "take_profit_pct": 1.5,
                "stop_loss_pct": 0.8,
                "position_size_pct": 15.0,
                "position_side": "long",
            },
        },
        {
            "name": "Range Compression Breakout",
            "description": "Trend strategy that watches for breakout after compression.",
            "rule_json": {
                "signal_type": "trend_follower",
                "entry_score": 78,
                "exit_score": 52,
                "take_profit_pct": 2.5,
                "stop_loss_pct": 1.1,
                "position_size_pct": 22.0,
                "position_side": "long",
            },
        },
        {
            "name": "Sideline Flow Watch",
            "description": "Watch for sidelined capital preparing to re-enter the market.",
            "rule_json": {
                "signal_type": "sideline_flow",
                "entry_score": 72,
                "exit_score": 45,
                "take_profit_pct": 1.2,
                "stop_loss_pct": 0.7,
                "position_size_pct": 12.0,
                "position_side": "long",
            },
        },
        {
            "name": "ABC Pullback Long",
            "description": "ABC pullback rule with a one-third retracement buy point and B*C/A target projection.",
            "rule_json": {
                "signal_type": "abc_pullback_long",
                "lookback_bars": 40,
                "volume_window": 20,
                "entry_score": 70,
                "volume_multiplier": 1.3,
                "retracement_min_ratio": 0.28,
                "retracement_max_ratio": 0.38,
                "entry_reclaim_ratio": 0.33,
                "wick_ratio_min": 0.25,
                "stop_buffer_pct": 0.8,
                "max_hold_bars": 40,
                "position_size_pct": 20.0,
                "position_side": "long",
            },
        },
    ]

    with SessionLocal() as session:
        for item in default_rules:
            exists = session.query(Strategy).filter(Strategy.name == item["name"]).first()
            if exists is None:
                session.add(
                    Strategy(
                        name=item["name"],
                        description=item["description"],
                        rule_json=json.dumps(item["rule_json"], ensure_ascii=False),
                        is_active=True,
                    )
                )
        session.commit()
    print("MarketMind seed strategies inserted.")


if __name__ == "__main__":
    main()
