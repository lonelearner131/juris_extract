import os
import psycopg2
from psycopg2.extras import RealDictCursor


def get_db_connection():
    """Creates a PostgreSQL connection using DATABASE_URL."""
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise ValueError("DATABASE_URL is not set in environment variables.")
    return psycopg2.connect(database_url)


def get_dict_cursor(conn):
    return conn.cursor(cursor_factory=RealDictCursor)


def init_db():
    """Creates and idempotently migrates the PostgreSQL tables for JurisExtract."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS cases (
                    id TEXT PRIMARY KEY,
                    filename TEXT,
                    storage_key TEXT,
                    pdf_data BYTEA,
                    case_title TEXT,
                    date_of_order TEXT,
                    parties_involved TEXT,
                    summary TEXT,
                    status TEXT DEFAULT 'pending_review',
                    ocr_used BOOLEAN DEFAULT FALSE,
                    chunks_retrieved INTEGER DEFAULT 0,
                    processing_ms INTEGER DEFAULT 0,
                    llm_provider TEXT,
                    created_at TIMESTAMPTZ DEFAULT NOW(),
                    verified_at TIMESTAMPTZ
                )
            ''')
            cursor.execute('''
                ALTER TABLE cases
                ADD COLUMN IF NOT EXISTS storage_key TEXT,
                ADD COLUMN IF NOT EXISTS pdf_data BYTEA,
                ADD COLUMN IF NOT EXISTS case_title TEXT,
                ADD COLUMN IF NOT EXISTS date_of_order TEXT,
                ADD COLUMN IF NOT EXISTS parties_involved TEXT,
                ADD COLUMN IF NOT EXISTS ocr_used BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS chunks_retrieved INTEGER DEFAULT 0,
                ADD COLUMN IF NOT EXISTS processing_ms INTEGER DEFAULT 0,
                ADD COLUMN IF NOT EXISTS llm_provider TEXT,
                ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
                ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ
            ''')

            cursor.execute('''
                CREATE TABLE IF NOT EXISTS action_items (
                    id SERIAL PRIMARY KEY,
                    case_id TEXT REFERENCES cases(id) ON DELETE CASCADE,
                    action_type TEXT,
                    compliance_action TEXT,
                    responsible_department TEXT,
                    timeline_days TEXT,
                    confidence_score INTEGER,
                    verbatim_source_quote TEXT,
                    page_number INTEGER DEFAULT 1,
                    status TEXT DEFAULT 'pending_review',
                    department_id TEXT,
                    execution_status TEXT DEFAULT 'Pending Action',
                    department_remarks TEXT DEFAULT '',
                    compliance_updated_at TIMESTAMPTZ,
                    verified_by TEXT,
                    updated_at TIMESTAMPTZ DEFAULT NOW()
                )
            ''')
            cursor.execute('''
                ALTER TABLE action_items
                ADD COLUMN IF NOT EXISTS page_number INTEGER DEFAULT 1,
                ADD COLUMN IF NOT EXISTS department_id TEXT,
                ADD COLUMN IF NOT EXISTS execution_status TEXT DEFAULT 'Pending Action',
                ADD COLUMN IF NOT EXISTS department_remarks TEXT DEFAULT '',
                ADD COLUMN IF NOT EXISTS compliance_updated_at TIMESTAMPTZ,
                ADD COLUMN IF NOT EXISTS verified_by TEXT,
                ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
            ''')

            cursor.execute('''
                CREATE TABLE IF NOT EXISTS translations_cache (
                    cache_key TEXT PRIMARY KEY,
                    item_id INTEGER,
                    target_language TEXT NOT NULL,
                    source_text TEXT NOT NULL,
                    translated_text TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
            ''')
            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_action_items_status
                ON action_items(status)
            ''')
            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_action_items_dept_id
                ON action_items(department_id)
            ''')
            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_cases_status
                ON cases(status)
            ''')
        conn.commit()
    finally:
        conn.close()
