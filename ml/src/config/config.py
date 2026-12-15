import os
import uuid
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")

# AWS IoT credentials are provisioned outside the repository and referenced by path.
MQTT_BROKER = os.getenv("AWS_MQTT_ENDPOINT", "")
MQTT_PORT = int(os.getenv("AWS_MQTT_PORT", "8883"))
MQTT_KEEPALIVE = 60
MQTT_TOPIC_PREFIX = os.getenv("MQTT_TOPIC_PREFIX", "garage/")
CLIENT_ID = f"Raspberry-Pi-{uuid.uuid4().hex[:8]}"
PRIVATE_KEY = os.getenv("AWS_IOT_PRIVATE_KEY_PATH", "")
CERTIFICATE = os.getenv("AWS_IOT_CERTIFICATE_PATH", "")
CA_CERT = os.getenv("AWS_IOT_CA_CERT_PATH", "")

# Optional local broker used for development and the ESP gate controller.
LOCAL_MQTT_BROKER = os.getenv("LOCAL_MQTT_BROKER", "localhost")
LOCAL_MQTT_PORT = int(os.getenv("LOCAL_MQTT_PORT", "1883"))
LOCAL_CLIENT_ID = "RPiLocal"
LOCAL_GATE_RESPONSE_TOPIC = "garage/local/response"

FLASK_HOST = os.getenv("FLASK_HOST", "0.0.0.0")
FLASK_PORT = int(os.getenv("FLASK_PORT", "5000"))
FLASK_UPLOAD_ROUTE = "/upload"

RUNTIME_DIR = Path(os.getenv("RAKNA_RUNTIME_DIR", str(PROJECT_ROOT / "runtime")))
RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
DB_FILE = str(RUNTIME_DIR / "buffer.db")
MAX_BUFFER_SIZE = int(os.getenv("MAX_BUFFER_SIZE", "1000"))
STATE_FILE = str(RUNTIME_DIR / "state.json")
LOG_FILE = str(RUNTIME_DIR / "app.log")

MASK_PATH = os.getenv("GARAGE_MASK_PATH", str(PROJECT_ROOT / "mask.png"))
VIDEO_PATH = os.getenv("GARAGE_VIDEO_PATH", "0")
SLOTS_TOPIC = "garage/slots"
EVENTS_TOPIC = "garage/slots/event"
SYSTEM_TOPIC = "garage/raspberry-status"
STATUS_TOPIC = "garage/status"
GATE_ENTRY_TOPIC = "garage/gate/entry/request"
GATE_EXIT_TOPIC = "garage/gate/exit/request"
GATE_RESPONSE_TOPIC = "garage/gate/event/response"

CONF_MIN = float(os.getenv("CONF_MIN", "0.30"))
PROCESS_INTERVAL = int(os.getenv("PROCESS_INTERVAL", "5"))
