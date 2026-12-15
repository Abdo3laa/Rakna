import cv2
import numpy as np
import time
import os
os.environ["QT_QPA_PLATFORM"] = "xcb"
os.environ["OPENCV_VIDEOIO_PRIORITY_MSMF"] = "0"

gs_pipeline = (
    "libcamerasrc ! "
    "video/x-raw, width=320, height=240, framerate=30/1 ! "
    "videoconvert ! "
    "video/x-raw, format=BGR ! "
    "appsink drop=1"
)

cap = cv2.VideoCapture(gs_pipeline, cv2.CAP_GSTREAMER)
if not cap.isOpened():
    print("Cannot open webcam")
    exit()

print("Opening webcam... waiting 5 seconds to capture a frame.")

for i in range(60):
    ret, frame = cap.read()
    if not ret:
        print("Failed to grab frame")
        exit()
    time.sleep(0.05)
cap.release()

print("Frame captured. Start drawing mask.")

# Use the original frame resolution (1920x1080)
image = frame.copy()
display_img = image  # No resizing
mask_display = np.zeros(display_img.shape[:2], dtype=np.uint8)
points = []

def click_event(event, x, y, flags, param):
    global points
    temp = display_img.copy()
    if event == cv2.EVENT_LBUTTONDOWN:
        points.append((x, y))
        cv2.circle(temp, (x, y), 5, (0, 0, 255), -1)
        for i in range(1, len(points)):
            cv2.line(temp, points[i-1], points[i], (0, 0, 255), 2)
        cv2.imshow("Draw Regions", temp)
        if len(points) == 4:
            cv2.fillPoly(mask_display, [np.array(points, np.int32)], 255)
            points = []

# NamedWindow with WINDOW_NORMAL allows the window to fit the screen 
# while maintaining the 1920x1080 coordinate system
cv2.namedWindow("Draw Regions", cv2.WINDOW_NORMAL)
cv2.setMouseCallback("Draw Regions", click_event)

while True:
    overlay = display_img.copy()
    red_mask = cv2.merge(
        [np.zeros_like(mask_display),
         np.zeros_like(mask_display),
         mask_display]
    )
    overlay = cv2.addWeighted(overlay, 0.8, red_mask, 0.4, 0)
    cv2.imshow("Draw Regions", overlay)
    key = cv2.waitKey(1) & 0xFF  # Changed to 1 to allow overlay refresh

    if key == ord('s'):
        save_path = os.path.join(os.getcwd(), "mask.png")
        # Since we are already at 1920x1080, we save mask_display directly
        cv2.imwrite(save_path, mask_display)
        print(f"Mask saved to {save_path}")
        break

    elif key == ord('q'):
        break

cv2.destroyAllWindows()
