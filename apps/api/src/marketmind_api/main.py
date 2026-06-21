import asyncio

from marketmind_api.runtime import ensure_runtime_paths

ensure_runtime_paths()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from marketmind_api.core.config import settings
from marketmind_api.routes.analysis import router as analysis_router
from marketmind_api.routes.backtests import router as backtests_router
from marketmind_api.routes.binance import router as binance_router
from marketmind_api.routes.dashboard import router as dashboard_router
from marketmind_api.routes.ingestion import router as ingestion_router
from marketmind_api.routes.paper import router as paper_router
from marketmind_api.routes.realtime import router as realtime_router
from marketmind_api.routes.markets import router as markets_router
from marketmind_api.routes.strategies import router as strategies_router
from marketmind_api.routes.health import router as health_router
from marketmind_api.routes.journal import router as journal_router
from marketmind_api.db.init import create_all_tables
from marketmind_api.db.session import SessionLocal
from marketmind_api.scripts.seed_market_snapshots import main as seed_market_snapshots
from marketmind_api.scripts.seed_markets import main as seed_markets
from marketmind_api.scripts.seed_strategies import main as seed_strategies
from marketmind_api.services.binance import BinanceClient
from marketmind_api.services.binance_stream import BinanceStreamRunner, persist_frame_to_db
from marketmind_api.services.paper import ensure_paper_account


def create_app() -> FastAPI:
    app = FastAPI(title="MarketMind API", version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router, prefix="/api")
    app.include_router(dashboard_router, prefix="/api/dashboard")
    app.include_router(ingestion_router, prefix="/api/ingestion")
    app.include_router(realtime_router)
    app.include_router(binance_router)
    app.include_router(markets_router, prefix="/api/markets")
    app.include_router(analysis_router, prefix="/api/analysis")
    app.include_router(strategies_router, prefix="/api/strategies")
    app.include_router(backtests_router, prefix="/api/backtests")
    app.include_router(paper_router, prefix="/api/paper")
    app.include_router(journal_router, prefix="/api/journal")

    @app.on_event("startup")
    async def startup_seed_local_data() -> None:
        create_all_tables()
        seed_markets()
        seed_strategies()
        seed_market_snapshots()
        if SessionLocal is not None:
            with SessionLocal() as session:
                ensure_paper_account(session)
                session.commit()

    @app.on_event("startup")
    async def startup_binance_streams() -> None:
        if not settings.enable_binance_streams:
            return
        client = BinanceClient(
            rest_base_url=settings.binance_rest_base_url,
            ws_base_url=settings.binance_ws_base_url,
            futures_ws_base_url=settings.binance_futures_ws_base_url,
        )
        runner = BinanceStreamRunner(client=client, persist_frame=persist_frame_to_db)
        app.state.binance_stream_task = asyncio.create_task(runner.run_forever())

    @app.on_event("shutdown")
    async def shutdown_binance_streams() -> None:
        task = getattr(app.state, "binance_stream_task", None)
        if task is not None:
            task.cancel()

    return app


app = create_app()
