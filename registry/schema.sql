-- Store registry schema. The CSV files in this folder are the source of truth;
-- build_db.py recreates registry.db from them on every run.

PRAGMA foreign_keys = ON;

CREATE TABLE stores (
    id              TEXT PRIMARY KEY,   -- slug, e.g. 'kc-tool'
    name            TEXT NOT NULL,
    url             TEXT,
    store_type      TEXT,
    categories      TEXT,               -- '; '-separated tags, e.g. 'tools; automotive'
    ships_from      TEXT,
    brand_focus     TEXT,
    check_method    TEXT NOT NULL,      -- how the tracker reads prices
    fallback_method TEXT,
    difficulty      TEXT CHECK (difficulty IN ('Easy', 'Medium', 'Hard', 'Unknown')),
    status          TEXT CHECK (status IN ('Active', 'Verify', 'Inactive')),
    notes           TEXT,
    source          TEXT
);

CREATE TABLE brands (
    id               TEXT PRIMARY KEY,
    name             TEXT NOT NULL,
    country          TEXT,
    categories       TEXT,
    product_strength TEXT,
    us_source        TEXT,
    dealer_list      TEXT,
    notes            TEXT,
    source           TEXT
);

CREATE TABLE store_brands (
    store_id   TEXT NOT NULL REFERENCES stores (id),
    brand_id   TEXT NOT NULL REFERENCES brands (id),
    authorized TEXT,
    source     TEXT,
    PRIMARY KEY (store_id, brand_id)
);

-- One row per (store, category) so category filters are plain SQL.
CREATE VIEW store_categories AS
WITH RECURSIVE split (store_id, tag, rest) AS (
    SELECT id, '', categories || ';' FROM stores
    UNION ALL
    SELECT store_id,
           trim(substr(rest, 1, instr(rest, ';') - 1)),
           substr(rest, instr(rest, ';') + 1)
    FROM split
    WHERE rest <> ''
)
SELECT store_id, tag AS category FROM split WHERE tag <> '';
