import os

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings


def _build_engine():
    url = settings.DATABASE_URL
    kwargs = {"pool_pre_ping": True}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
        kwargs["pool_recycle"] = 1800
    return create_engine(url, **kwargs)


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    # Postgres（Supabase）下表结构由 migration 管理；SQLite 下自动建表 + 补列
    if settings.DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
        _ensure_sqlite_columns()


# create_all 不会给已存在的表加新列，这里补齐增量列
_SQLITE_EXTRA_COLUMNS = {
    "llm_usage_logs": {
        "alias": "TEXT NOT NULL DEFAULT ''",
        "upstream": "TEXT NOT NULL DEFAULT ''",
        "upstream_model": "TEXT NOT NULL DEFAULT ''",
        "latency_ms": "INTEGER NOT NULL DEFAULT 0",
        "status": "TEXT NOT NULL DEFAULT 'ok'",
        "request_id": "TEXT NOT NULL DEFAULT ''",
    },
    "llm_api_keys": {
        "quota": "NUMERIC(12, 6)",
        "used": "NUMERIC(12, 6) NOT NULL DEFAULT 0",
        "allowed_models": "TEXT NOT NULL DEFAULT ''",
    },
}


def _ensure_sqlite_columns():
    with engine.connect() as conn:
        for table, columns in _SQLITE_EXTRA_COLUMNS.items():
            try:
                existing = {row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})")}
            except Exception:
                continue
            for col, ddl in columns.items():
                if col not in existing:
                    conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}")
        conn.commit()
