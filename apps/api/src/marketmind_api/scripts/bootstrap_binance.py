from __future__ import annotations

import argparse
from datetime import datetime, timezone

from marketmind_api.core.config import settings
from marketmind_api.services.binance import BinanceClient
from marketmind_api.services.ingestion import backfill_binance_history, bootstrap_binance_latest_snapshots


def _parse_dt(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def main() -> None:
    parser = argparse.ArgumentParser(description="Bootstrap Binance market data into MarketMind.")
    parser.add_argument("--start-time", help="ISO datetime, e.g. 2026-06-01T00:00:00+00:00")
    parser.add_argument("--end-time", help="ISO datetime, e.g. 2026-06-19T00:00:00+00:00")
    parser.add_argument("--symbol", choices=["BTCUSDT", "ETHUSDT", "SOLUSDT"], default=None)
    parser.add_argument("--timeframe", choices=["15m", "1h", "4h", "1d"], default=None)
    args = parser.parse_args()

    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
    )

    if args.start_time and args.end_time:
        result = backfill_binance_history(
            client=client,
            start_time=_parse_dt(args.start_time),
            end_time=_parse_dt(args.end_time),
            symbol=args.symbol,
            timeframe=args.timeframe,
        )
    else:
        result = bootstrap_binance_latest_snapshots(client)

    print(
        {
            "exchange": result.exchange,
            "symbols": result.symbols,
            "timeframes": result.timeframes,
            "records_processed": result.records_processed,
        }
    )


if __name__ == "__main__":
    main()

