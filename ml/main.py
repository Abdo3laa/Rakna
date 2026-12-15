# main.py (في الـ root directory)
import os
import threading
import time
import glob # 👈 نقلناه فوق مع الـ imports
import psutil

os.environ["QT_QPA_PLATFORM"] = "xcb"
os.environ["OPENCV_VIDEOIO_PRIORITY_MSMF"] = "0"

from src.database import init_db, flush_buffer
import src.mqtt_handler as mqtt_handler
from src.garage_main import garage_loop
from src.mqtt_handler import send_event
from src.flask_server import app  

print("[MAIN] Initializing database...")
init_db()

print("[MAIN] Connecting to MQTT (AWS + Local)...")
mqtt_handler.connect_mqtt()

# ================= 1. Pi Status Thread =================
def pi_status_loop():
    while True:
        try:
            with open("/sys/class/thermal/thermal_zone0/temp") as f:
                temp = round(int(f.read()) / 1000, 1)
        except:
            temp = None

        send_event({
            "type": "pi_status",
            "cpu_temp": temp,
            "cpu_usage": psutil.cpu_percent(),
            "ram_used": psutil.virtual_memory().percent,
            "disk_used": psutil.disk_usage('/').percent,
        })
        time.sleep(60)

pi_status_thread = threading.Thread(target=pi_status_loop, daemon=True)
pi_status_thread.start()

# ================= 2. Garage Loop Thread =================
print("[MAIN] Starting garage monitoring loop in background...")
garage_thread = threading.Thread(target=garage_loop, args=(send_event,), daemon=True)
garage_thread.start()

# ================= 3. Buffer Flush Thread =================
print("[MAIN] Starting periodic buffer flush...")
def buffer_flush_loop():
    while True:
        if mqtt_handler.aws_connected:
            print("[BUFFER] Flushing buffered events...")
            flush_buffer(mqtt_handler.send_event)
        time.sleep(60)

flush_thread = threading.Thread(target=buffer_flush_loop, daemon=True)
flush_thread.start()

# ================= 4. Disk Cleaner Thread (مكانها الصح هنا) =================
print("[MAIN] Starting local storage disk cleaner...")
def disk_cleaner_loop():
    """بيلف كل ساعة يمسح فيديوهات الجراج اللي بقالها أكتر من يوم"""
    while True:
        time.sleep(3600) 
        now = time.time()
        for f in glob.glob("local_vids/*.mp4"):
            if os.stat(f).st_mtime < now - 86400:
                try:
                    os.remove(f)
                    print(f"[CLEANER] Deleted old video: {f}")
                except Exception as e:
                    print(f"[CLEANER] Error deleting {f}: {e}")

cleaner_thread = threading.Thread(target=disk_cleaner_loop, daemon=True)
cleaner_thread.start()


# ================= 5. Start Flask Server (آخر حاجة دايماً) =================
print("[MAIN] ALL BACKGROUND TASKS STARTED")
print("[FLASK] Starting Flask server on http://0.0.0.0:5000 (this will block the main thread)")

try:
    # طالما threaded=True، فلاسك هيشيل الـ Requests اللي جاية من الـ ESP والباكيند في ثريدز لوحدها بسلاسة
    app.run(host="0.0.0.0", port=5000, threaded=True, debug=False)
except Exception as e:
    print(f"[FLASK] Error starting Flask: {e}")