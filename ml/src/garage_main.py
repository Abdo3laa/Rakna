# src/garage_main.py
import cv2
import numpy as np
import time
import os
from pathlib import Path
from ultralytics import YOLO
from src.sort import Sort
from src.config.config import MASK_PATH
from src.database import handle_event
from src.utils import deep_diff
from datetime import datetime, timezone, timedelta
from PIL import ImageFont, ImageDraw, Image
from src.utils import normalize_plate
import arabic_reshaper
from bidi.algorithm import get_display

import queue # === جديد ===
import threading # === جديد ===
from src.storage import upload_file # === جديد ===

# ================= 1. Config =================
INPUT_WIDTH, INPUT_HEIGHT = 512, 384
ENTRY_LINE_Y = INPUT_HEIGHT // 2
SPOT_THRESHOLD = 0.45
FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
gs_pipeline = (
    "libcamerasrc ! "
    "video/x-raw, width=640, height=480, framerate=20/1 ! "
    "videoconvert ! "
    "video/x-raw, format=BGR ! "
    "appsink drop=1 max-buffers=1"
)
MAX_LAG_FRAMES = 100
MAX_MATCH_DIST = 250
SPOT_FREE_DEBOUNCE = 7  # فريمات قبل تأكيد إن السلوت فاضي فعلاً
FPS = 20.0  # === جديد: ثابت يستخدم في كل تعريفات الـ VideoWriter ===

# === جديد: طابور الفريمات وإعدادات الفيديو ===
video_queue = queue.Queue(maxsize=300) 
snapshot_queue = queue.Queue()

def snapshot_worker_thread():
    """ثريد خلفي يرفع السنابشوتات على فايربيز من غير ما يوقف الكاميرا"""
    while True:
        frame_copy, event_data, send_event_func = snapshot_queue.get()
        snap_path = f"snapshot_{event_data['slot_id']}_{event_data['event_type']}.jpg"
        cv2.imwrite(snap_path, frame_copy)
        event_data["image_url"] = upload_file(snap_path, cloud_folder="snapshots")
        if os.path.exists(snap_path): os.remove(snap_path)
        handle_event(event_data, send_event_func)
        snapshot_queue.task_done()

def video_recorder_thread():
    """ثريّد خلفي منفصل تماماً لكتابة الفيديوهات على الفلاشة"""
    os.makedirs("local_vids", exist_ok=True)
    current_minute = datetime.now().strftime("%Y%m%d_%H%M")
    video_filename = f"local_vids/garage_{current_minute}.mp4"
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    video_writer = cv2.VideoWriter(video_filename, fourcc, FPS, (INPUT_WIDTH, INPUT_HEIGHT))

    video_start_time = time.time()
    frames_written = 0
    last_frame = None

    print("[RECORDER] Continuous background video recording started.")

    while True:
        frame_to_write = video_queue.get()
        if frame_to_write is None: break

        # === جديد: متابعة الزمن الحقيقي عشان مدة الفيديو تتطابق مع الزمن الفعلي ===
        elapsed = time.time() - video_start_time
        expected_frames = int(elapsed * FPS)

        # لو الـ processing كان بطيء (YOLO تقيل) -> كرر آخر فريم لحد ما نلحق بالزمن الحقيقي
        if last_frame is not None:
            while frames_written < expected_frames:
                video_writer.write(last_frame)
                frames_written += 1

        # لو لسه مش متقدمين على الزمن الحقيقي -> اكتب الفريم الجديد
        if frames_written <= expected_frames:
            video_writer.write(frame_to_write)
            frames_written += 1

        last_frame = frame_to_write

        # تشيك: هل قلبنا على دقيقة جديدة؟
        now_minute = datetime.now().strftime("%Y%m%d_%H%M")
        if now_minute != current_minute:
            video_writer.release()
            current_minute = now_minute
            video_filename = f"local_vids/garage_{current_minute}.mp4"
            video_writer = cv2.VideoWriter(video_filename, fourcc, FPS, (INPUT_WIDTH, INPUT_HEIGHT))
            video_start_time = time.time()
            frames_written = 0
            last_frame = None

        video_queue.task_done()

def handle_video_request(requested_time):
    """
    🚀 [دالة الأوامر الذكية]
    بيستدعيها الـ MQTT handler في ثريد منفصل لما الباكيند يطلب فيديو دقيقة معينة.
    تبحث عن الفيديو محلياً، ترفعه لكلوديناري، وتبعت الرابط للباكيند.
    """
    video_filename = f"local_vids/garage_{requested_time}.mp4"
    print(f"[VIDEO REQ] Looking for local video: {video_filename}")
    
    # استيراد دالة إرسال الأحداث محلياً جوه الدالة لتجنب الـ Circular Import (الاستدعاء الدائري)
    from src.mqtt_handler import send_event
    
    if os.path.exists(video_filename):
        try:
            print(f"[VIDEO REQ] File found! Starting On-Demand upload to Cloudinary...")
            
            # الرفع لكلوديناري في المجلد المخصص للأرشيف المطلوب
            video_url = upload_file(video_filename, cloud_folder="requested_videos")
            
            if video_url:
                print(f"[VIDEO REQ] Upload success! URL: {video_url}")
                # تجهيز الرد الناجح للباكيند
                response_event = {
                    "type": "requested_video_url",
                    "timestamp": requested_time,
                    "video_url": video_url,
                    "status": "SUCCESS"
                }
                send_event(response_event)
            else:
                print("[VIDEO REQ] Upload failed (Cloudinary returned None)")
                send_event({
                    "type": "requested_video_url",
                    "timestamp": requested_time,
                    "video_url": None,
                    "status": "FAILED",
                    "error": "Cloudinary upload failed"
                })
        except Exception as e:
            print(f"[VIDEO REQ] Error during upload process: {e}")
            send_event({
                "type": "requested_video_url",
                "timestamp": requested_time,
                "video_url": None,
                "status": "FAILED",
                "error": str(e)
            })
    else:
        print(f"[VIDEO REQ] Video for timestamp {requested_time} not found on Pi!")
        # رد ذكي وشيك للباكيند عشان الفرونت إند يفهم إن الملف مش موجود وميفضلش يعمل Loading لللانهاية
        send_event({
            "type": "requested_video_url",
            "timestamp": requested_time,
            "video_url": None,
            "status": "NOT_FOUND",
            "error": "Video file not found on local storage (maybe auto-deleted)"
        })
# ================= 2. Setup Mask & Spots =================
mask_ref = cv2.imread(MASK_PATH, cv2.IMREAD_GRAYSCALE)
if mask_ref is None:
    raise FileNotFoundError(f"Mask not found at {MASK_PATH}")
mask_ref = cv2.resize(mask_ref, (INPUT_WIDTH, INPUT_HEIGHT))
_, binary_mask = cv2.threshold(mask_ref, 127, 255, cv2.THRESH_BINARY)
num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary_mask, connectivity=4)
spots_coords = [(x, y, w, h) for i, (x, y, w, h, a) in enumerate(stats[1:], 1) if a > 500]

# ================= State =================
entry_queue = []
gate_active = False
track_to_plate = {}
plate_to_track = {}
last_track_centers = {}
track_to_spot = {}
frame_count = 0
spot_occupancy = {i: None for i in range(len(spots_coords))}
last_state = None
disappeared_tracks = []  # {'plate': str, 'last_pos': (x,y), 'frame_lost': int}
spot_pending_free = {}   # {spot_idx: {'tid': tid, 'plate': plate, 'count': int}}

slot_id_map = {
    0: "A-01",
    1: "A-02",
    2: "B-01",
    3: "B-02",
    4: "C-01",
    5: "EMG-01",
}

# ================= 3. Helpers =================
def draw_arabic_text(img, text, position, font_size=18, color=(255, 255, 255)):
    reshaped_text = arabic_reshaper.reshape(text)
    bidi_text = get_display(reshaped_text)
    img_pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(img_pil)
    try:
        font = ImageFont.truetype(FONT_PATH, font_size)
    except:
        font = ImageFont.load_default()
    draw.text(position, bidi_text, font=font, fill=(color[2], color[1], color[0]))
    return cv2.cvtColor(np.array(img_pil), cv2.COLOR_RGB2BGR)

def distance(a, b):
    return np.hypot(a[0] - b[0], a[1] - b[1])

def on_gate_plate_detected(plate: str):
    global gate_active
    entry_queue.append(plate)
    gate_active = True
    print(f"[GATE] Approved plate added -> {plate}")

def assign_plate_to_track(tid, plate):
    if not plate: return
    track_to_plate[tid] = plate
    plate_to_track[plate] = tid
    print(f"[ASSIGN] Plate {plate} -> Track {tid}")

# ================= 4. Garage Loop =================
def garage_loop(send_event_func):
    global gate_active, entry_queue, track_to_plate, plate_to_track
    global last_track_centers, track_to_spot, frame_count, spot_occupancy
    global last_state, disappeared_tracks, spot_pending_free

    os.environ["QT_QPA_PLATFORM"] = "xcb"
    cap = cv2.VideoCapture(gs_pipeline, cv2.CAP_GSTREAMER)
    if not cap.isOpened():
        return

    tracker = Sort(max_age=MAX_LAG_FRAMES, min_hits=1, iou_threshold=0.1)
    vehicle_model_path = Path(__file__).resolve().parent / "models" / "My_model_2000Dataset_int8.tflite"
    track_model = YOLO(str(vehicle_model_path), task="detect")

    recorder = threading.Thread(target=video_recorder_thread, daemon=True)
    recorder.start()
    snapshot_worker = threading.Thread(target=snapshot_worker_thread, daemon=True)
    snapshot_worker.start()

    while True:
        ret, frame = cap.read()
        if not ret: continue
        frame = cv2.resize(frame, (INPUT_WIDTH, INPUT_HEIGHT))
        frame_count += 1

        # === جديد: ارمي الفريم فوراً في الطابور عشان يتسجل في الخلفية ===
        if not video_queue.full():
            video_queue.put(frame.copy())

        detections = np.empty((0, 5))
        results = track_model(frame, verbose=False)[0]
        for box in results.boxes:
            conf = float(box.conf[0])
            if conf > 0.45:
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                detections = np.vstack([detections, [x1, y1, x2, y2, conf]])

        # ---- Raw occupancy check (independent of SORT track IDs) ----
        # ده هو جوهر الحل: نسأل YOLO مباشرة "في عربية فوق السلوت ده؟"
        # بدل ما نسأل SORT عن tid
        spot_occupied_raw = [False] * len(spots_coords)
        for det in detections:
            dx1, dy1, dx2, dy2, _conf = det
            dcy = (dy1 + dy2) / 2
            if dcy < ENTRY_LINE_Y:
                continue
            det_area = max(1, (dx2 - dx1) * (dy2 - dy1))
            for i, (sx, sy, sw, sh) in enumerate(spots_coords):
                ix, iy = max(dx1, sx), max(dy1, sy)
                iw = min(dx2, sx + sw) - ix
                ih = min(dy2, sy + sh) - iy
                if iw > 0 and ih > 0 and (iw * ih) / det_area > SPOT_THRESHOLD:
                    spot_occupied_raw[i] = True

        tracks = tracker.update(detections)

        current_active_ids = set()
        frame_centers = {}

        # 1. Process Active Tracks
        for t in tracks:
            x1, y1, x2, y2, tid = t
            tid = int(tid)
            cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
            current_active_ids.add(tid)
            frame_centers[tid] = (cx, cy)
            if tid not in track_to_plate:
                prev_pos = last_track_centers.get(tid)
                if prev_pos and prev_pos[1] < ENTRY_LINE_Y <= cy:
                    if entry_queue:
                        plate = entry_queue.pop(0)
                        assign_plate_to_track(tid, plate)

        # 2. Handle Disappearances
        old_ids = set(last_track_centers.keys())
        disappeared_this_frame = old_ids - current_active_ids

        for tid in disappeared_this_frame:
            plate = track_to_plate.get(tid)
            if plate:
                disappeared_tracks.append({
                    'plate': plate,
                    'last_pos': last_track_centers[tid],
                    'frame_lost': frame_count
                })
            if tid in last_track_centers: del last_track_centers[tid]

        # 3. Re-Identification Logic
        unknown_tracks = [tid for tid in current_active_ids if tid not in track_to_plate and frame_centers[tid][1] >= ENTRY_LINE_Y]

        for utid in unknown_tracks:
            u_pos = frame_centers[utid]
            best_match = None
            min_dist = MAX_MATCH_DIST
            for i, d_track in enumerate(disappeared_tracks):
                dist = distance(u_pos, d_track['last_pos'])
                if dist < min_dist:
                    min_dist = dist
                    best_match = i
            if best_match is not None:
                recovered_plate = disappeared_tracks.pop(best_match)['plate']
                assign_plate_to_track(utid, recovered_plate)

        # 4. Emergency Assignment
        still_unknown = [tid for tid in current_active_ids if tid not in track_to_plate and frame_centers[tid][1] >= ENTRY_LINE_Y]
        if still_unknown and entry_queue:
            still_unknown.sort(key=lambda tid: frame_centers[tid][1], reverse=True)
            plate = entry_queue.pop(0)
            assign_plate_to_track(still_unknown[0], plate)

        # 5. Clean up stale disappeared tracks
        disappeared_tracks = [d for d in disappeared_tracks if (frame_count - d['frame_lost']) < MAX_LAG_FRAMES]

        # 6. Update global state for next frame
        last_track_centers.update(frame_centers)

        # 7. Spot Detection & Visualization
        for t in tracks:
            x1, y1, x2, y2, tid = t
            tid = int(tid)
            if tid not in current_active_ids: continue

            cx, cy = frame_centers[tid]
            plate_val = track_to_plate.get(tid, "Unknown")
            if cy < ENTRY_LINE_Y: continue

            cv2.rectangle(frame, (int(x1), int(y1)), (int(x2), int(y2)), (255, 255, 255), 2)
            frame = draw_arabic_text(frame, plate_val, (int(x1), int(y1) - 25), font_size=16)

            car_area = max(1, (x2 - x1) * (y2 - y1))
            for i, (sx, sy, sw, sh) in enumerate(spots_coords):
                ix, iy = max(x1, sx), max(y1, sy)
                iw, ih = min(x2, sx + sw) - ix, min(y2, sy + sh) - iy
                if iw > 0 and ih > 0 and (iw * ih) / car_area > SPOT_THRESHOLD:
                    track_to_spot[tid] = i
                    spot_occupancy[i] = tid

        # ---- Clear spots: بس لو raw YOLO مش شايف عربية فوق السلوت ----
        # (مش معتمدين على tid اختفى من SORT)
        for tid in list(track_to_spot.keys()):
            spot_idx = track_to_spot[tid]
            if spot_occupancy.get(spot_idx) == tid and not spot_occupied_raw[spot_idx]:
                leaving_plate = track_to_plate.get(tid)
                spot_pending_free[spot_idx] = {
                    'tid': tid,
                    'plate': leaving_plate,
                    'count': 0
                }
                track_to_spot.pop(tid)

        # ---- Debounce: تأكيد AVAILABLE بس لو YOLO فضل مش شايف عربية ----
        for spot_idx in list(spot_pending_free.keys()):
            pending = spot_pending_free[spot_idx]

            if spot_occupied_raw[spot_idx]:
                # YOLO لسه شايف عربية -> إلغاء (حتى لو SORT فقد الـ tid)
                del spot_pending_free[spot_idx]
                continue

            pending['count'] += 1

            if pending['count'] >= SPOT_FREE_DEBOUNCE:
                snapshot_queue.put((frame.copy(), {
                    "type": "slot_event",
                    "slot_id": slot_id_map[spot_idx],
                    "plate_number": normalize_plate(pending['plate']),
                    "event_type": "AVAILABLE",
                    "timestamp": datetime.now(timezone(timedelta(hours=2))).isoformat()
                }, send_event_func))
                spot_occupancy[spot_idx] = None
                del spot_pending_free[spot_idx]

        # Entry events
        for i in range(len(spots_coords)):
            old_status = (last_state or {}).get("slots", {}).get(f"slot{i+1}", {}).get("status")
            new_status = "occupied" if spot_occupancy[i] is not None else "free"
            plate = normalize_plate(track_to_plate.get(spot_occupancy[i])) if spot_occupancy[i] is not None else None
            if old_status == "free" and new_status == "occupied":
                snapshot_queue.put((frame.copy(), {
                    "type": "slot_event",
                    "slot_id": slot_id_map[i],
                    "plate_number": plate,
                    "event_type": "OCCUPIED",
                    "timestamp": datetime.now(timezone(timedelta(hours=2))).isoformat()
                }, send_event_func))

        new_state = {
            "slots": {
                f"slot{i+1}": {
                    "status": "occupied" if spot_occupancy[i] is not None else "free",
                    "plate": normalize_plate(track_to_plate.get(spot_occupancy[i])) if spot_occupancy[i] is not None else None
                } for i in range(len(spots_coords))
            }
        }
        if deep_diff(last_state or {}, new_state):
            last_state = new_state.copy()

        for tid in disappeared_this_frame:
            if tid in track_to_plate:
                del track_to_plate[tid]

        # UI
        cv2.line(frame, (0, ENTRY_LINE_Y), (INPUT_WIDTH, ENTRY_LINE_Y), (255, 0, 0), 2)
        for i, (x, y, w, h) in enumerate(spots_coords):
            c = (0, 0, 255) if spot_occupancy[i] is not None else (0, 255, 0)
            cv2.rectangle(frame, (x, y), (x + w, y + h), c, 2)
            cv2.putText(frame, f"S{i+1}", (x + 5, y + 15), cv2.FONT_HERSHEY_SIMPLEX, 0.4, c, 1)

        cv2.imshow("Smart Garage", frame)
        if cv2.waitKey(1) & 0xFF == ord('q'): break

    cap.release()
    cv2.destroyAllWindows()
