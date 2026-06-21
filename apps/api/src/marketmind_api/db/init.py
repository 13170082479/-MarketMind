from marketmind_api.db.base import Base
from marketmind_api.db.session import engine
import marketmind_api.models  # noqa: F401


def create_all_tables() -> None:
    if engine is None:
        raise RuntimeError("DATABASE_URL is not configured")
    Base.metadata.create_all(bind=engine)
