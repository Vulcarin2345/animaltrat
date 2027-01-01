"""Borra INE vencidas. Programar a diario: python -m app.purge"""
from .db import SessionLocal, init_db
from .routers.verification import purge_expired_ine

if __name__ == "__main__":
    init_db()
    with SessionLocal() as db:
        print(f"INE purgadas: {purge_expired_ine(db)}")
