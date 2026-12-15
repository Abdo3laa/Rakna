# Rakna ML and Edge Pipeline

This guide describes the implementation in `ml/src/flask_server.py`, `ml/src/garage_main.py`, `ml/src/mqtt_handler.py`, and `ml/src/database.py`. Model binaries are already exported for TFLite inference; the repository does not include the original training datasets or a reproducible training workflow.

## 1. Gate image and plate reading

The Flask service receives entry/exit images from the gate workflow. The inference code loads two TFLite YOLO models lazily through `get_models()`:

1. `Plate_Detector_Model_int8.tflite` localizes plate regions.
2. `LicenceReader_Model_int8.tflite` detects the characters in each plate crop.

`recognize_license()` filters low-confidence character detections using the configured `CONF_MIN`, orders the predictions, maps supported Arabic letter and digit labels, and selects the best plate candidate. The normalization helpers produce a consistent plate string for backend reservation lookup.

The deployed gate path in this archive uses a plate detector and a character detector. The third vehicle detector is used by the garage-camera tracker, not as an additional sequential gate model. This distinction matters when describing the architecture and reporting results.

## 2. Garage camera and track generation

`garage_loop()` reads the configured Raspberry Pi camera pipeline, resizes frames, and runs `My_model_2000Dataset_int8.tflite` for vehicle detection. SORT assigns a track ID across frames. The parking mask is loaded from `GARAGE_MASK_PATH` (default `ml/mask.png`) and connected components define the parking-space regions.

The current implementation includes these association settings in `garage_main.py`:

- A vehicle track is associated with the entry queue when it crosses the configured entry line.
- `SPOT_THRESHOLD` is the minimum vehicle-box intersection ratio used to mark a parking region occupied.
- `SPOT_FREE_DEBOUNCE` requires multiple consecutive observations before a space is considered free.
- `MAX_LAG_FRAMES` and `MAX_MATCH_DIST` bound track persistence and matching behavior.

These values are implementation settings, not independently validated performance guarantees. Camera placement, mask alignment, occlusion, and lighting can affect track-to-space assignment.

## 3. Plate-to-track handoff

The edge service keeps a queue of plates approved at the gate. When a new garage track crosses the entry line, the next queued plate is assigned to that track. The relationship is maintained while the vehicle moves through the garage and is used to associate slot occupancy events with a vehicle identity.

The intended session chain is:

    entry plate event -> backend authorization -> garage track ID -> parking-space event -> exit plate event -> closed session

The exit camera reads the plate again. The backend matches the exit event to the active vehicle session, calculates the parking duration, and releases the assigned space.

## 4. Event transport and offline behavior

The edge process publishes structured events through MQTT. AWS IoT Core handles cloud communication; a local broker can be configured for Raspberry Pi/ESP development. `database.py` writes pending events to SQLite so transient connectivity loss does not immediately discard the event queue. The runtime database, logs, videos, and snapshots are created under the runtime or capture paths and are excluded from version control.

Garage snapshots and requested video segments can be uploaded to Cloudinary. Uploading is skipped when Cloudinary environment variables are not configured.

## 5. Model inventory

| Model file | Stage | Runtime |
| --- | --- | --- |
| `ml/models/Plate_Detector_Model_int8.tflite` | Plate localization at the gate | Ultralytics TFLite |
| `ml/models/LicenceReader_Model_int8.tflite` | Plate-character detection/OCR | Ultralytics TFLite |
| `ml/src/models/My_model_2000Dataset_int8.tflite` | Garage vehicle detection | Ultralytics TFLite |

The quantized model files are inference artifacts. Dataset collection, annotation, training details, model conversion commands, and hardware benchmarking were not included in the supplied source archive. Do not claim those steps are reproducible until the corresponding assets and scripts are added.

## 6. Reported metrics and evaluation plan

The supplied resume reports over 95% accuracy for Egyptian license-plate recognition. The repository does not specify the test-set size, split procedure, exact-match definition, confidence interval, or per-stage metrics. Treat the value as a project-reported result.

For a stronger public evaluation, report at least:

- Plate detector precision/recall or mAP at a defined IoU threshold.
- OCR character error rate and exact-plate accuracy, with plate-level train/test separation.
- Results by lighting, camera angle, blur, occlusion, and day/night conditions.
- Entry false-accept and false-reject rates, separately from raw OCR accuracy.
- Raspberry Pi model, input resolution, per-stage latency, and end-to-end gate decision latency.
- Vehicle tracking metrics and slot-assignment accuracy on held-out videos.

## 7. Device configuration

Copy `ml/.env.example` to `ml/.env`, supply provisioned AWS IoT certificate paths and Cloudinary credentials, then run `python main.py` on the Raspberry Pi with the camera, broker, and TFLite runtime configured. Never place private keys or provider secrets inside the repository.
