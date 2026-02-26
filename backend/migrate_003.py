"""YEET-003 migration: Add enriched Gamma fields to markets and snapshots tables.

Run once: python migrate_003.py
Safe to re-run — checks if columns exist before adding.
"""

import sqlite3
import sys


DB_PATH = "data/yeet.db"

# (table, column, type)
NEW_COLUMNS = [
    # Market table — new Gamma fields
    ("markets", "spread", "REAL"),
    ("markets", "best_bid", "REAL"),
    ("markets", "best_ask", "REAL"),
    ("markets", "last_trade_price", "REAL"),
    ("markets", "volume_1w", "REAL"),
    ("markets", "volume_1m", "REAL"),
    ("markets", "price_change_24h", "REAL"),
    ("markets", "price_change_1w", "REAL"),
    ("markets", "price_change_1m", "REAL"),
    # Snapshot table — enriched fields
    ("snapshots", "liquidity", "REAL"),
    ("snapshots", "spread", "REAL"),
    ("snapshots", "best_bid", "REAL"),
    ("snapshots", "best_ask", "REAL"),
]


def get_existing_columns(cursor: sqlite3.Cursor, table: str) -> set[str]:
    cursor.execute(f"PRAGMA table_info({table})")
    return {row[1] for row in cursor.fetchall()}


def migrate():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    added = 0
    skipped = 0

    for table, column, col_type in NEW_COLUMNS:
        existing = get_existing_columns(cursor, table)
        if column in existing:
            skipped += 1
            continue

        sql = f"ALTER TABLE {table} ADD COLUMN {column} {col_type}"
        cursor.execute(sql)
        print(f"  + {table}.{column} ({col_type})")
        added += 1

    conn.commit()
    conn.close()

    print(f"\nDone. Added {added} columns, skipped {skipped} (already exist).")


if __name__ == "__main__":
    print(f"YEET-003 Migration: {DB_PATH}")
    print("=" * 40)
    try:
        migrate()
    except Exception as e:
        print(f"FAILED: {e}", file=sys.stderr)
        sys.exit(1)
