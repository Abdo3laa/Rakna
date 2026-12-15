import json
import os
import ssl
import threading
import time
import paho.mqtt.client as mqtt
from datetime import datetime
from src.config.config import (
    MQTT_BROKER, MQTT_PORT, MQTT_KEEPALIVE, MQTT_TOPIC_PREFIX, STATE_FILE,
    CLIENT_ID, PRIVATE_KEY, CERTIFICATE, CA_CERT, GATE_RESPONSE_TOPIC,
    GATE_ENTRY_TOPIC, GATE_EXIT_TOPIC, EVENTS_TOPIC, LOCAL_MQTT_BROKER,
    LOCAL_MQTT_PORT, LOCAL_CLIENT_ID, LOCAL_GATE_RESPONSE_TOPIC, SYSTEM_TOPIC
)
import logging
logging.basicConfig(level=logging.DEBUG, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')

# AWS Client
aws_connected = False
aws_client = mqtt.Client(
    client_id=CLIENT_ID,
    protocol=mqtt.MQTTv311,
    clean_session=True
)
aws_client.tls_set(
    ca_certs=CA_CERT,
    certfile=CERTIFICATE,
    keyfile=PRIVATE_KEY,
    tls_version=ssl.PROTOCOL_TLSv1_2
)
aws_client.enable_logger(logging.getLogger('paho'))
aws_client.tls_insecure_set(False)

# Local Client (for Mosquitto)
local_connected = False
local_client = mqtt.Client(client_id=LOCAL_CLIENT_ID)

def on_aws_message(client, userdata, msg):
    print(f"aws message recieved on topic: {msg.topic} parsing...")
    
    # 🚀 [تعديل جديد] 1. التعامل مع أمر طلب فيديو معين من الباكيند
    if msg.topic == "garage/raspberry/command":
        try:
            payload = json.loads(msg.payload.decode())
            print(f"[AWS CMD] Command received: {payload}")
            
            if payload.get("action") == "get_video":
                requested_time = payload.get("timestamp")  # المتوقع يجيلنا بصيغة: 20260618_1758
                if requested_time:
                    print(f"[AWS CMD] Dispatching upload for video timestamp: {requested_time}")
                    # استدعاء دالة البحث والرفع من الـ garage_main جوه ثريد منفصل تماماً
                    from src.garage_main import handle_video_request
                    threading.Thread(target=handle_video_request, args=(requested_time,)).start()
                else:
                    print("[AWS CMD] action 'get_video' received but 'timestamp' field is missing!")
        except Exception as e:
            print(f"[AWS CMD] Error processing video command: {e}")
        return # اخرج عشان ميكملش لتشيك بوابات الدخول

    # 2. التعامل مع ردود بوابات الدخول والخروج (الكود الأصلي بتاعك)
    if msg.topic == GATE_RESPONSE_TOPIC:
        try:
            payload = json.loads(msg.payload.decode())
            print(f"[AWS] Response received: {payload}")

            # Forward to local MQTT for ESP (safe - won't crash if not connected)
            try:
                if local_connected:
                    local_client.publish(LOCAL_GATE_RESPONSE_TOPIC, json.dumps(payload), qos=1)
                    print(f"[LOCAL] Forwarded response to {LOCAL_GATE_RESPONSE_TOPIC}")
                else:
                    print("[LOCAL] Local MQTT not connected - response not forwarded to ESP (OK for testing)")
            except Exception as e:
                print(f"[LOCAL] Error forwarding to local MQTT: {e}")

            decision = payload.get("decision")
            gate = payload.get("gate")

            # فقط في حالة الدخول (entry) ومسموح
            if decision == "ALLOW_ENTRY" and gate == "gate1":
                plate = payload.get("plateNumber") or payload.get("plate")
                if plate:
                    from src.garage_main import on_gate_plate_detected
                    on_gate_plate_detected(plate)
                    print(f"[GATE] ALLOWED ENTRY - Plate added to queue: {plate}")
                else:
                    print("[GATE] ALLOW_ENTRY but no plate in response!")

        except Exception as e:
            print(f"[AWS] Error processing response: {e}")

aws_client.on_message = on_aws_message


def on_aws_connect(client, userdata, flags, rc):
    global aws_connected
    if rc == 0:
        aws_connected = True
        print("[AWS MQTT] Connected successfully.")
        try:
            # الاشتراك في توبيك الـ Gate المعتاد
            aws_client.subscribe(GATE_RESPONSE_TOPIC) 
            print(f"[AWS MQTT] Subscribed to {GATE_RESPONSE_TOPIC}")
            
            # 🚀 [تعديل جديد] الاشتراك في توبيك استقبال الأوامر من الباكيند
            VIDEO_COMMAND_TOPIC = "garage/raspberry/command"
            aws_client.subscribe(VIDEO_COMMAND_TOPIC)
            print(f"[AWS MQTT] Subscribed to {VIDEO_COMMAND_TOPIC}")
            
        except Exception as e:
            print(f"[AWS MQTT] Subscription error: {e}")

        threading.Timer(2, send_full_snapshot, args=(client,)).start()  
    else:
        print(f"[AWS MQTT] Connection failed: {rc}")


def on_aws_disconnect(client, userdata, rc):
    global aws_connected
    aws_connected = False
    print(f"[AWS MQTT] Disconnected with reason code: {rc}")
    if rc != 0:
        print("[AWS MQTT] Unexpected disconnect, will reconnect...")

def on_local_connect(client, userdata, flags, rc):
    global local_connected
    if rc == 0:
        local_connected = True
        print("[LOCAL MQTT] Connected successfully.")
    else:
        print(f"[LOCAL MQTT] Connection failed: code {rc}")

def on_local_disconnect(client, userdata, rc):
    global local_connected
    local_connected = False
    if rc != 0:
        print("[LOCAL MQTT] Disconnected, will reconnect...")

local_client.on_connect = on_local_connect
local_client.on_disconnect = on_local_disconnect

def load_state():
    if os.path.exists(STATE_FILE):
        with open(STATE_FILE, "r") as f:
            return json.load(f)
    return {}

def save_state(state):
    tmp_file = STATE_FILE + ".tmp"
    with open(tmp_file, "w") as f:
        json.dump(state, f, indent=4)
    os.replace(tmp_file, STATE_FILE)

def send_full_snapshot(client):
    state = load_state()
    if not state:
        print("[SYNC] No saved state found.")
        return
    print("[SYNC] Sending full snapshot...")
    for section, data in state.items():
        topic = f"{MQTT_TOPIC_PREFIX}{section}"
        payload = json.dumps({"timestamp": datetime.utcnow().isoformat(), "data": data})
        client.publish(topic, payload, qos=1, retain=True)
        print(f"[SYNC] Snapshot sent → {topic}")

def connect_mqtt():
    # AWS Connection
    print("[MQTT] Connecting to AWS IoT...")
    while True:
        try:
            aws_client.reconnect_delay_set(min_delay=1, max_delay=60)
            aws_client.connect(MQTT_BROKER, MQTT_PORT, MQTT_KEEPALIVE)
            aws_client.loop_start()
            print("[AWS MQTT] Connected and loop started")
            break
        except Exception as e:
            print(f"[AWS MQTT] Connection error: {e}. Retrying in 5s...")
            time.sleep(5)

    print("[MQTT] Attempting local MQTT connection (optional)...")
    try:
        local_client.reconnect_delay_set(min_delay=1, max_delay=60)
        local_client.connect(LOCAL_MQTT_BROKER, LOCAL_MQTT_PORT, MQTT_KEEPALIVE)
        local_client.loop_start()
        print("[LOCAL MQTT] Connected successfully")
    except Exception as e:
        print(f"[LOCAL MQTT] Failed to connect (Mosquitto not running?) - Continuing without local MQTT: {e}")
        print("[LOCAL MQTT] This is OK for testing without ESP32")

    print("[MQTT] All MQTT connections handled - proceeding to start other components")


def publish_change(client, change):
    for section, data in change.items():
        topic = f"{MQTT_TOPIC_PREFIX}{section}"
        payload = json.dumps({"timestamp": datetime.utcnow().isoformat(), "data": data}, ensure_ascii=False)
        client.publish(topic, payload, qos=1, retain=True)
        print(f"[MQTT] Published change in {section} → {topic}")
        print(payload)
    return True

def send_event(event):
    global aws_connected
    
    if aws_connected:
        if event.get("type") == "enter":
            topic = GATE_ENTRY_TOPIC
        elif event.get("type") == "exit":
            topic = GATE_EXIT_TOPIC
        elif event.get("type") == "pi_status":
            topic = SYSTEM_TOPIC
        # 🚀 [تعديل جديد] إذا كان الحدث عبارة عن إرسال رابط الفيديو المطلوب للباكيند
        elif event.get("type") == "requested_video_url":
            topic = "garage/slots/video_response"
        else:
            topic = EVENTS_TOPIC
        
        payload = json.dumps({
            "timestamp": datetime.utcnow().isoformat(),
            **event
        }, ensure_ascii=False)  
        aws_client.publish(topic, payload, qos=1)
        print(f"[AWS MQTT] Event sent → {topic}: {payload}")
        return True
    return False

# إعداد callbacks
aws_client.on_connect = on_aws_connect
aws_client.on_disconnect = on_aws_disconnect