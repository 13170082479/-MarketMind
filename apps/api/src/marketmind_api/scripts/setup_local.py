from __future__ import annotations

import argparse

from marketmind_api.core.config import settings
from marketmind_api.db.init import create_all_tables
from marketmind_api.scripts.bootstrap_binance import _parse_dt
from marketmind_api.services.paper import ensure_paper_account
from marketmind_api.scripts.seed_market_snapshots import main as seed_market_snapshots_main
from marketmind_api.scripts.seed_markets import main as seed_markets_main
from marketmind_api.scripts.seed_strategies import main as seed_strategies_main
from marketmind_api.services.binance import BinanceClient
from marketmind_api.services.ingestion import backfill_binance_history, bootstrap_binance_latest_snapshots
from marketmind_api.db.session import SessionLocal


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize the local MarketMind runtime.")
    parser.add_argument("--bootstrap-latest", action="store_true", help="Fetch and store latest Binance snapshots.")
    parser.add_argument("--start-time", help="ISO datetime for historical backfill.")
    parser.add_argument("--end-time", help="ISO datetime for historical backfill.")
    parser.add_argument("--symbol", choices=["BTCUSDT", "ETHUSDT", "SOLUSDT"], default=None)
    parser.add_argument("--timeframe", choices=["15m", "1h", "4h", "1d"], default=None)
    args = parser.parse_args()

    create_all_tables()
    seed_markets_main()
    seed_strategies_main()
    seed_market_snapshots_main()

    if SessionLocal is not None:
        with SessionLocal() as session:
            ensure_paper_account(session)
            session.commit()

    client = BinanceClient(
        rest_base_url=settings.binance_rest_base_url,
        ws_base_url=settings.binance_ws_base_url,
        futures_ws_base_url=settings.binance_futures_ws_base_url,
    )

    if args.start_time and args.end_time:
        result = backfill_binance_history(
            client=client,
            start_time=_parse_dt(args.start_time),
            end_time=_parse_dt(args.end_time),
            symbol=args.symbol,
            timeframe=args.timeframe,
        )
        print(
            {
                "mode": "backfill",
                "exchange": result.exchange,
                "symbols": result.symbols,
                "timeframes": result.timeframes,
                "records_processed": result.records_processed,
            }
        )
        return

    if args.bootstrap_latest:
        result = bootstrap_binance_latest_snapshots(client)
        print(
            {
                "mode": "bootstrap_latest",
                "exchange": result.exchange,
                "symbols": result.symbols,
                "timeframes": result.timeframes,
                "records_processed": result.records_processed,
            }
        )
        return

    print("Local runtime initialized: tables created and markets seeded.")


if __name__ == "__main__":
    main()
