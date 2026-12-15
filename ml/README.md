# Rakna Edge Vision Service

Python services for Raspberry Pi gate plate recognition, garage vehicle detection and tracking, MQTT event publishing, and offline event buffering.

## Vision pipeline

- Gate plate localization: `models/Plate_Detector_Model_int8.tflite`
- Character detection/OCR: `models/LicenceReader_Model_int8.tflite`
- Garage vehicle detection: `src/models/My_model_2000Dataset_int8.tflite`
- Tracking and slot association: `src/garage_main.py` with SORT and the parking mask in `mask.png`
- Gate image API and recognition: `src/flask_server.py`
- MQTT, local buffering, and storage: `src/mqtt_handler.py`, `src/database.py`, and `src/storage.py`

The gate code uses plate and character models; the garage camera uses a separate vehicle detector. Details, thresholds, and evaluation caveats are in [the pipeline guide](../docs/ML_PIPELINE.md).

## Raspberry Pi setup

Use a Raspberry Pi image with working camera/GStreamer/OpenCV support and the TFLite runtime supported by the installed Ultralytics release. Install Python dependencies from this directory:

    python -m venv .venv
    # Activate the virtual environment, then:
    python -m pip install -r requirements.txt
    cp .env.example .env

Edit `.env` with external AWS IoT certificate paths, Cloudinary credentials, camera/mask paths, and local broker settings. Keep key and certificate files outside Git.

Start the edge process from this directory:

    python main.py

The process starts the gate Flask service, garage camera loop, MQTT handlers, and local event buffering. A Raspberry Pi camera, configured GStreamer pipeline, MQTT endpoint, and compatible TFLite delegate are required for a full hardware run. Hardware-free execution is not verified.

## Model and data policy

The three quantized TFLite artifacts used by the current inference code are included in the repository. The original image/video datasets, training scripts, runtime databases, logs, snapshots, local recordings, and unused duplicate checkpoints are excluded.
