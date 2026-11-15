"""Rebuild registry.db from the CSV files in this folder.

Usage:
    python build_db.py            # writes registry.db next to this script
    python build_db.py out.db     # or to a path of your choosing

The CSVs are the source of truth; the database is disposable and recreated
on every run. Foreign keys are enforced, so a store_brands row pointing at a
store or brand that doesn't exist stops the build with an error.
"""

import csv
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TABLES = ("stores", "brands", "store_brands")  # load order respects foreign keys


def load_table(conn: sqlite3.Connection, table: str) -> int:
    with open(HERE / f"{table}.csv", newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        cols = reader.fieldnames or []
        placeholders = ", ".join("?" for _ in cols)
        sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders})"
        rows = [[(row[c] or None) for c in cols] for row in reader]
    conn.executemany(sql, rows)
    return len(rows)


def main() -> None:
    db_path = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "registry.db"
    db_path.unlink(missing_ok=True)

    conn = sqlite3.connect(db_path)
    try:
        conn.executescript((HERE / "schema.sql").read_text(encoding="utf-8"))
        with conn:
            for table in TABLES:
                print(f"{table:13} {load_table(conn, table):>4} rows")
        problems = conn.execute("PRAGMA foreign_key_check").fetchall()
        if problems:
            sys.exit(f"Foreign key problems: {problems}")
    finally:
        conn.close()
    print(f"Built {db_path}")


if __name__ == "__main__":
    main()
