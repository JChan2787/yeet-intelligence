"""YEET-003 Session 2 migration: Add order book depth fields to markets and snapshots.

Run once: python migrate_004.py
Safe to re-run — checks if columns exist before adding.
"""

import sqlite3
import sys


DB_PATH = "data/yeet.db"

# (table, column, type)
NEW_COLUMNS = [
    # Market table — order book depth metrics
    ("markets", "depth_bid_10pct", "REAL"),
    ("markets", "depth_ask_10pct", "REAL"),
    ("markets", "book_imbalance", "REAL"),
    # Snapshot table — depth metrics for historical tracking
    ("snapshots", "depth_bid_10pct", "REAL"),
    ("snapshots", "depth_ask_10pct", "REAL"),
    ("snapshots", "book_imbalance", "REAL"),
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
    print(f"YEET-003 Session 2 Migration: {DB_PATH}")
    print("=" * 40)
    try:
        migrate()
    except Exception as e:
        print(f"FAILED: {e}", file=sys.stderr)
        sys.exit(1)
