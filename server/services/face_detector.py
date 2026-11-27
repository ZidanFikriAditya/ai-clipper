#!/usr/bin/env python3
import sys
import os
import json
import subprocess

def detect_face(video_path, timestamp, cascade_path=None):
    width = 1920
    height = 1080

    # Probe actual video dimensions using ffprobe if available
    try:
        ffprobe_bin = "ffprobe"
        if os.path.exists("./bin/ffprobe"):
            ffprobe_bin = "./bin/ffprobe"
        cmd = [
            ffprobe_bin, "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0", video_path
        ]
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL).decode().strip()
        if 'x' in out:
            w_str, h_str = out.split('x')
            width = int(w_str)
            height = int(h_str)
    except Exception:
        pass

    target_ar = 1080.0 / 640.0  # 1.6875 (width / height for 1/3 top grid)

    # Smart fallback crop (centered upper frame or typical streamer camera)
    def_crop_h = int(min(height, width / target_ar))
    def_crop_w = int(def_crop_h * target_ar)
    def_crop_x = int((width - def_crop_w) / 2)
    def_crop_y = int(min(height - def_crop_h, height * 0.05))

    fallback_result = {
        "detected": False,
        "video_width": width,
        "video_height": height,
        "crop": {
            "x": def_crop_x,
            "y": def_crop_y,
            "w": def_crop_w,
            "h": def_crop_h
        }
    }

    # Check for cv2
    try:
        import cv2
    except ImportError:
        return fallback_result

    # Locate haarcascade xml
    possible_cascade_paths = [
        cascade_path,
        "./bin/haarcascade_frontalface_default.xml",
        "/usr/share/opencv4/haarcascades/haarcascade_frontalface_default.xml",
        "/usr/share/opencv/haarcascades/haarcascade_frontalface_default.xml"
    ]
    actual_cascade = None
    for p in possible_cascade_paths:
        if p and os.path.exists(p):
            actual_cascade = p
            break

    if not actual_cascade:
        return fallback_result

    # Extract 1 frame at timestamp using ffmpeg
    tmp_frame_path = f"/tmp/face_detect_{os.getpid()}_{int(float(timestamp)*10)}.jpg"
    try:
        ffmpeg_bin = "ffmpeg"
        if os.path.exists("./bin/ffmpeg"):
            ffmpeg_bin = "./bin/ffmpeg"
        
        subprocess.run([
            ffmpeg_bin, "-y", "-thread_queue_size", "1024", "-ss", str(timestamp), "-i", video_path,
            "-vframes", "1", "-q:v", "2", tmp_frame_path
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

        if not os.path.exists(tmp_frame_path):
            return fallback_result

        img = cv2.imread(tmp_frame_path)
        if img is None:
            return fallback_result

        h_img, w_img = img.shape[:2]
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        face_cascade = cv2.CascadeClassifier(actual_cascade)
        faces = face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=4,
            minSize=(int(w_img * 0.05), int(h_img * 0.05))
        )

        if len(faces) == 0:
            return fallback_result

        # Find the most prominent face
        best_face = None
        max_area = 0
        for (x, y, w, h) in faces:
            area = w * h
            if area > max_area:
                max_area = area
                best_face = (x, y, w, h)

        if not best_face:
            return fallback_result

        fx, fy, fw, fh = best_face
        face_cx = fx + fw / 2.0
        face_cy = fy + fh / 2.0

        # Calculate crop rectangle with 1.6875 aspect ratio
        # Give comfortable headroom and shoulders
        crop_h = int(fh * 2.5)
        crop_w = int(crop_h * target_ar)

        # Ensure within image bounds
        if crop_w > w_img:
            crop_w = w_img
            crop_h = int(crop_w / target_ar)
        if crop_h > h_img:
            crop_h = h_img
            crop_w = int(crop_h * target_ar)

        # Center on face with headroom bias (eyes/face at top 40% of crop)
        crop_x = int(face_cx - crop_w / 2.0)
        crop_y = int(face_cy - crop_h * 0.42)

        # Clamp boundaries
        crop_x = max(0, min(crop_x, w_img - crop_w))
        crop_y = max(0, min(crop_y, h_img - crop_h))

        return {
            "detected": True,
            "video_width": w_img,
            "video_height": h_img,
            "face": {"x": int(fx), "y": int(fy), "w": int(fw), "h": int(fh)},
            "crop": {"x": crop_x, "y": crop_y, "w": crop_w, "h": crop_h}
        }

    except Exception:
        return fallback_result
    finally:
        if os.path.exists(tmp_frame_path):
            try:
                os.remove(tmp_frame_path)
            except Exception:
                pass

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(json.dumps({"detected": False, "error": "Usage: face_detector.py <video_path> <timestamp_sec> [cascade_path]"}))
        sys.exit(1)

    v_path = sys.argv[1]
    t_sec = float(sys.argv[2])
    c_path = sys.argv[3] if len(sys.argv) > 3 else None

    res = detect_face(v_path, t_sec, c_path)
    print(json.dumps(res))
