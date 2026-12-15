# src/flask_server.py

from src.storage import upload_file
import os
from pathlib import Path
from flask import Flask, request, jsonify
import cv2
import numpy as np
from ultralytics import YOLO
from src.utils import normalize_plate
from src.config.config import (

    CONF_MIN,

    FLASK_HOST,

    FLASK_PORT,

    FLASK_UPLOAD_ROUTE

)

from src.mqtt_handler import send_event

from src.database import handle_event

import uuid

import os

from datetime import datetime


app = Flask(__name__)
PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = PROJECT_ROOT / "models"


# Load YOLO models

plate_model = None

reader_model = None


UPLOAD_FOLDER = str(PROJECT_ROOT / 'raw')

if not os.path.exists(UPLOAD_FOLDER):

    os.makedirs(UPLOAD_FOLDER)



def get_models():

    global plate_model, reader_model

    if plate_model is None:

        plate_model = YOLO(str(MODEL_DIR / "Plate_Detector_Model_int8.tflite"))

        reader_model = YOLO(str(MODEL_DIR / "LicenceReader_Model_int8.tflite"))

        print("[FLASK] Models loaded successfully! Server ready for requests.")

    return plate_model, reader_model


arabic_mapping = {

    'alif': 'أ', 'baa': 'ب', 'taa': 'ت', 'thaa': 'ث', 'jeem': 'ج', '7aa': 'ح',

    'khaa': 'خ', 'daal': 'د', 'zaal': 'ذ', 'raa': 'ر', 'zay': 'ز',

    'seen': 'س', 'sheen': 'ش', 'saad': 'ص', 'daad': 'ض', 'Taa': 'ط',

    'Thaa': 'ظ', 'ain': 'ع', 'ghayn': 'غ', 'faa': 'ف',

    'qaaf': 'ق', 'kaaf': 'ك', 'laam': 'ل', 'meem': 'م', 'noon': 'ن',

    'haa': 'ه', 'waw': 'و', 'yaa': 'ي',

    '0': '٠', '1': '١', '2': '٢', '3': '٣', '4': '٤',

    '5': '٥', '6': '٦', '7': '٧', '8': '٨', '9': '٩'

}


def recognize_license(frame):

    plate_model, reader_model = get_models()

    """Detect plate and read Arabic characters using two YOLO models."""

    img_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)


    plate_results = plate_model(img_rgb)[0]


    best_text = ""

    best_conf = 0.0


    for box in plate_results.boxes.xyxy:

        x1, y1, x2, y2 = map(int, box)

        plate_crop = img_rgb[y1:y2, x1:x2]


        reader_results = reader_model(plate_crop)[0]

        items = []


        for b, cls, conf in zip(

            reader_results.boxes.xyxy,

            reader_results.boxes.cls,

            reader_results.boxes.conf

        ):

            if conf.item() < CONF_MIN:

                continue


            cls_name = reader_model.names[int(cls)]

            label = arabic_mapping.get(cls_name, cls_name)

            items.append((int(b[0]), label, conf.item()))


        # Separate numbers and letters

        numbers = [i for i in items if i[1] in '٠١٢٣٤٥٦٧٨٩']

        letters = [i for i in items if i[1] not in '٠١٢٣٤٥٦٧٨٩']


        # للأرقام: عادي من اليسار لليمين (لأن الأرقام دايمًا تتقرا كده في اللوحات)

        numbers.sort(key=lambda x: x[0])


        # للحروف: نقلب الترتيب عشان تتقرا من اليمين لليسار

        letters.sort(key=lambda x: x[0], reverse=True)


        text = "".join(x[1] for x in numbers)

        if letters:

            text += "-" + "".join(x[1] for x in letters)


        if numbers or letters:

            conf_avg = sum(x[2] for x in numbers + letters) / len(numbers + letters)

        else:

            conf_avg = 0.0


        if conf_avg > best_conf:

            best_conf = conf_avg

            best_text = text


    return best_text, best_conf



@app.route(FLASK_UPLOAD_ROUTE, methods=['POST'])

def upload_image():

    print("[Flask] :Uploaded image recieved processing image.... ")

    direction = request.args.get('direction')  # entry or exit
    
    print("-------------------------------------------------------------")
    print(f"direction got from the uploaded image is : {direction} ")
    print("-------------------------------------------------------------")


    if not direction or direction not in ['entry', 'exit']:

           print("couldn't find the direction in the image args, exiting...")

           return jsonify({"error": "Invalid or missing 'direction' parameter (entry/exit)"}), 400


    if 'imageFile' not in request.files:

             print("couldn't find image in the files request data")

             return jsonify({"error": "No image file provided"}), 400


    file = request.files['imageFile']

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    filename = f"capture-{timestamp}.jpg"

    save_path = os.path.join(UPLOAD_FOLDER,filename)

    file.save(save_path)

    print("image saved to the directory")

    file.seek(0)

    #img_array = np.frombuffer(file.read(), np.uint8)

    # frame = cv2.imdecode(img_array, cv2.IMREAD_COLOR)

    frame = cv2.imread(save_path)

    frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

    print("image has been gone for GRAY SCALE")

    if frame is None:

            print("couldn't transfer the image, invalid or courrupted")

            return jsonify({"error": "Invalid or corrupted image"}), 400


    plate_raw, conf = recognize_license(frame)
    print(f"[DEBUG] raw plate from model: '{plate_raw}' conf: {conf}")
    plate = normalize_plate(plate_raw)
    print(f"[DEBUG] normalized plate: '{plate}'")

    print(f"plate {plate} - conf {conf}")

    if conf < CONF_MIN:

            print(f"very low confidence for this plate {conf}, YOU HAVE DISABLED THE RETURN FOR TESTING MAKE SURE ONCE FINISHED UNCOMMENT THE RETURN STATEMENT AND REMOVE THE STATIC PLATENUMBER!!!!!")

            return jsonify({"error": "Low confidence plate detection", "conf": conf}), 400

    print(plate)

    print(conf)

    # Generate unique request ID

    request_id = str(uuid.uuid4())


    # Prepare event for backend

    event = {

        "requestId": request_id,

        "plateNumber": plate,

        "direction": direction,

        "gate": "gate1" if direction == "entry" else "gate2",

        "type": "enter" if direction == "entry" else "exit",

        "conf": float(conf)

    }


    print(event)


    # Send to backend via MQTT (with buffer support)

    handle_event(event, send_event)

    print("was sent to the mqtt backend")

    # Respond to client (ESP or curl) - processing started

    return jsonify({

        "status": "processing",

        "plate": plate,                   

        "requestId": request_id,

        "conf": round(conf, 3)

    }, ensure_ascii=False), 202  


@app.route('/get-video', methods=['POST'])
def get_video():
    """
    الباكيند هيبعت ريكويست فيه التوقيت اللي عايزه كدا:
    { "timestamp": "20260618_1605" }
    """
    data = request.get_json()
    if not data or "timestamp" not in data:
        return jsonify({"status": "error", "message": "Missing timestamp parameter"}), 400
        
    target_time = data.get("timestamp") # الصيغة المتوقعة: YYYYMMDD_HHMM
    expected_file = f"local_vids/garage_{target_time}.mp4"
    
    # التأكد إن ملف دقيقة الفيديو دي موجود على الفلاشة فعلاً
    if os.path.exists(expected_file):
        print(f"[FLASK] Video found for {target_time}. Uploading to Cloud...")
        
        # الرفع للـ Storage (بياخد حوالي ثانيتين تلاتة لأن حجمه صغير 4 ميجا)
        video_url = upload_file(expected_file, cloud_folder="requested_videos")
        
        if video_url:
            return jsonify({
                "status": "success",
                "video_url": video_url
            }), 200
        else:
            return jsonify({"status": "error", "message": "Cloud upload failed"}), 500
    else:
        return jsonify({"status": "error", "message": f"Video for time {target_time} not found locally"}), 404

if __name__ == "__main__":

    app.run(host=FLASK_HOST, port=FLASK_PORT, threaded=True) 
