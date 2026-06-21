from marketmind_api.db.init import create_all_tables
from marketmind_api.db.session import SessionLocal
from marketmind_api.models.market import Market


def main() -> None:
    create_all_tables()
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured")

    with SessionLocal() as session:
        for symbol in ("BTCUSDT", "ETHUSDT", "SOLUSDT"):
            for timeframe in ("1m", "15m", "1h", "4h", "1d"):
                exists = (
                    session.query(Market)
                    .filter(Market.symbol == symbol, Market.timeframe == timeframe)
                    .first()
                )
                if exists is None:
                    session.add(Market(symbol=symbol, exchange="binance", timeframe=timeframe, is_active=True))
        session.commit()
    print("MarketMind seed markets inserted.")


if __name__ == "__main__":
    main()
