# src/database.py
import sqlite3
import json
import logging
from src.config.config import DB_FILE, MAX_BUFFER_SIZE, LOG_FILE

logging.basicConfig(filename=LOG_FILE, level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
def init_db():
    """إنشاء الجدول إذا مش موجود."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS buffer (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            payload BLOB NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()
    logging.info("Database initialized")

def save_to_buffer(data):
    payload = json.dumps(data)  # خليها متغير عادي (مش tuple)
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("INSERT INTO buffer (payload) VALUES (?)", (payload,))  # لاحظ الكوما بعد payload
    conn.commit()
    conn.close()
    logging.info(f"Event saved to buffer: {payload}")
    cleanup_buffer()

def get_buffered_data():
    """استرجاع كل البيانات المخزنة."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("SELECT id, payload FROM buffer ORDER BY id ASC")
    rows = [(row[0], (row[1])) for row in cursor.fetchall()]
    conn.close()
    return rows

def delete_from_buffer(record_id):
    """حذف record بعد الإرسال."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM buffer WHERE id = ?", (record_id,))
    conn.commit()
    conn.close()
    logging.info(f"Buffer record {record_id} deleted")

def cleanup_buffer():
    """حذف أقدم record لو الـ buffer مليان."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM buffer")
    if cursor.fetchone()[0] > MAX_BUFFER_SIZE:
        cursor.execute("DELETE FROM buffer WHERE id IN (SELECT id FROM buffer ORDER BY created_at ASC LIMIT 1)")
        conn.commit()
        logging.warning("Buffer overflow, oldest record deleted")
    conn.close()

def handle_event(event, send_func):
    """الدالة الرئيسية: جرب إرسال، لو فشل احفظ."""
    if send_func(event):  # send_func من mqtt_handler
        logging.info("Event sent directly ✅")
    else:
        save_to_buffer(event)
        logging.warning("Event saved to SQLite due to network failure ❌")

def flush_buffer(send_func):
    """أعد إرسال كل المخزن."""
    buffered = get_buffered_data()
    for record_id, payload in buffered:
        data = json.loads(payload)
        if send_func(data):
            delete_from_buffer(record_id)
            logging.info(f"Buffered event {record_id} sent and deleted ✅")
        else:
            logging.error(f"Failed to send buffered event {record_id}, retrying later ❌")