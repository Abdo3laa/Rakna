#Press 'r' to record | 'q' to quit
import cv2
import os
import time

gs_pipeline = (
    "libcamerasrc ! "
    "video/x-raw, width=640, height=480, framerate=15/1 ! "
    "videoconvert ! "
    "video/x-raw, format=BGR ! "
    "appsink drop=1 max-buffers=1"
)

def camera():
    os.environ["QT_QPA_PLATFORM"] = "xcb"  # ← ضيف دا
    cap = cv2.VideoCapture(gs_pipeline, cv2.CAP_GSTREAMER)

    if not cap.isOpened():
        print("Camera failed to open")
        return

    recording = False
    out = None

    print("Press 'r' to record | 'q' to quit")

    while True:
        ret, frame = cap.read()

        if not ret:
            continue

        # -------- RECORDING --------
        if recording and out is not None:
            out.write(frame)

        # -------- SHOW RAW CAMERA --------
        cv2.imshow("Camera", frame)

        key = cv2.waitKey(1) & 0xFF

        # Quit
        if key == ord('q'):
            break

        # Toggle recording
        elif key == ord('r'):
            recording = not recording

            if recording:
                print("Recording started")

                filename = os.path.join(
                    os.getcwd(),
                    f"record_{int(time.time())}.mp4"
                )

                fourcc = cv2.VideoWriter_fourcc(*'mp4v')

                out = cv2.VideoWriter(
                    filename,
                    fourcc,
                    15.0,
                    (frame.shape[1], frame.shape[0])
                )

                if not out.isOpened():
                    print("ERROR: Failed to start recording")
                    recording = False
                    out = None
                else:
                    print("Saving to:", filename)

            else:
                print("Recording stopped")
                if out:
                    out.release()
                    out = None

    cap.release()
    if out:
        out.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    camera()
