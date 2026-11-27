#!/usr/bin/env python3
import sys
import os
import json
import math
import subprocess
import glob
import tempfile
import shutil
import cv2
import numpy as np

def load_face_detector():
    """
    Load OpenCV Caffe DNN SSD Face Detector.
    Falls back to Haar Cascade if Caffe model files are not available.
    """
    possible_dirs = [
        "/app/bin",
        "./bin",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../bin"),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "../bin"),
        os.path.join(os.getcwd(), "bin")
    ]

    proto_path = None
    model_path = None

    for d in possible_dirs:
        p_proto = os.path.join(d, "deploy.prototxt")
        p_model = os.path.join(d, "res10_300x300_ssd_iter_140000.caffemodel")
        if os.path.exists(p_proto) and os.path.exists(p_model):
            proto_path = p_proto
            model_path = p_model
            break

    if proto_path and model_path:
        try:
            net = cv2.dnn.readNetFromCaffe(proto_path, model_path)
            net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
            net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
            return {"type": "dnn", "net": net}
        except Exception as e:
            sys.stderr.write(f"Failed to load Caffe DNN face detector: {e}\n")

    # Fallback to Haar Cascades
    cascade_dirs = [
        "/usr/share/opencv4/haarcascades",
        "/usr/share/opencv/haarcascades",
        "./bin",
        "/app/bin"
    ]
    for d in cascade_dirs:
        p_haar = os.path.join(d, "haarcascade_frontalface_default.xml")
        if os.path.exists(p_haar):
            try:
                cascade = cv2.CascadeClassifier(p_haar)
                return {"type": "haar", "cascade": cascade}
            except Exception as e:
                sys.stderr.write(f"Failed to load Haar cascade: {e}\n")

    return None

def detect_faces_in_frame(detector, frame, w_img, h_img):
    """
    Detect faces using either Caffe DNN (high accuracy, angles, profiles) or Haar cascade.
    Returns deduplicated faces sorted from left to right:
    [{ 'x', 'y', 'w', 'h', 'cx', 'cy', 'conf' }]
    """
    if detector is None or frame is None:
        return []

    h_f, w_f = frame.shape[:2]
    faces = []

    if detector["type"] == "dnn":
        net = detector["net"]
        # Resize to 300x300 as expected by SSD MobileNet / ResNet10 SSD
        blob = cv2.dnn.blobFromImage(
            cv2.resize(frame, (300, 300)),
            scalefactor=1.0,
            size=(300, 300),
            mean=(104.0, 177.0, 123.0),
            swapRB=False,
            crop=False
        )
        net.setInput(blob)
        detections = net.forward()

        for i in range(detections.shape[2]):
            conf = float(detections[0, 0, i, 2])
            if conf >= 0.45:
                box = detections[0, 0, i, 3:7] * np.array([w_img, h_img, w_img, h_img])
                x1, y1, x2, y2 = box.astype(int)
                x1 = max(0, min(w_img - 1, x1))
                y1 = max(0, min(h_img - 1, y1))
                x2 = max(0, min(w_img, x2))
                y2 = max(0, min(h_img, y2))
                w_box = x2 - x1
                h_box = y2 - y1

                # Filter out tiny noise / artifacts
                if w_box >= int(w_img * 0.035) and h_box >= int(h_img * 0.035):
                    faces.append({
                        "x": int(x1),
                        "y": int(y1),
                        "w": int(w_box),
                        "h": int(h_box),
                        "cx": int(x1 + w_box / 2.0),
                        "cy": int(y1 + h_box / 2.0),
                        "conf": round(conf, 3)
                    })

    elif detector["type"] == "haar":
        cascade = detector["cascade"]
        target_small_w = 640
        if w_img > target_small_w:
            scale = float(target_small_w) / float(w_img)
            small_h = int(h_img * scale)
            small_frame = cv2.resize(frame, (target_small_w, small_h), interpolation=cv2.INTER_LINEAR)
            gray = cv2.cvtColor(small_frame, cv2.COLOR_BGR2GRAY)
            inv_scale = 1.0 / scale
        else:
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            inv_scale = 1.0
            scale = 1.0

        min_w = max(20, int(w_img * scale * 0.035))
        min_h = max(20, int(h_img * scale * 0.035))

        raw_faces = cascade.detectMultiScale(
            gray,
            scaleFactor=1.12,
            minNeighbors=4,
            minSize=(min_w, min_h)
        )

        for (sx, sy, sw, sh) in raw_faces:
            x = int(sx * inv_scale)
            y = int(sy * inv_scale)
            w = int(sw * inv_scale)
            h = int(sh * inv_scale)
            if w >= int(w_img * 0.035) and h >= int(h_img * 0.035):
                faces.append({
                    "x": int(x),
                    "y": int(y),
                    "w": int(w),
                    "h": int(h),
                    "cx": int(x + w / 2.0),
                    "cy": int(y + h / 2.0),
                    "conf": 0.8
                })

    if not faces:
        return []

    # Sort faces from left to right horizontally
    faces.sort(key=lambda f: f["cx"])

    # Non-maximum suppression / deduplicate overlaps
    deduped = []
    for f in faces:
        overlap = False
        for d in deduped:
            # Overlap in x and y
            dx = abs(f["cx"] - d["cx"])
            dy = abs(f["cy"] - d["cy"])
            avg_w = (f["w"] + d["w"]) * 0.5
            avg_h = (f["h"] + d["h"]) * 0.5
            if dx < avg_w * 0.65 and dy < avg_h * 0.65:
                overlap = True
                # Keep higher confidence if available
                if f.get("conf", 0) > d.get("conf", 0):
                    d.update(f)
                break
        if not overlap:
            deduped.append(f)

    return deduped

def compute_tight_crop(face, target_aspect_ratio, w_img, h_img, zoom_mode="portrait"):
    """
    Computes a tight, natural framing crop centered around a person's face.
    target_aspect_ratio: width / height (e.g. 9/16 = 0.5625, 1080/960 = 1.125, 360/960 = 0.375)
    zoom_mode: 'portrait' (comfortable head & upper body) or 'wide'
    """
    f_w = face.get("w", int(w_img * 0.15))
    f_h = face.get("h", int(h_img * 0.25))
    f_cx = face.get("cx", w_img // 2)
    f_cy = face.get("cy", int(h_img * 0.4))

    # Calculate optimal crop height around face:
    # 2.4x to 2.8x face height gives comfortable headroom + shoulders + upper torso
    target_h = int(f_h * 2.5)
    # Ensure it's not smaller than 45% of video height and not larger than 100%
    target_h = max(int(h_img * 0.45), min(h_img, target_h))

    # Corresponding crop width
    target_w = int(round(target_h * target_aspect_ratio))

    # If target width exceeds video width, constrain width to w_img and recompute height
    if target_w > w_img:
        target_w = w_img
        target_h = int(round(target_w / target_aspect_ratio))

    # Ensure even dimensions for ffmpeg crop
    target_w = target_w - (target_w % 2)
    target_h = min(h_img, target_h - (target_h % 2))

    # Horizontal centering on face center
    crop_x = int(f_cx - target_w // 2)
    crop_x = max(0, min(w_img - target_w, crop_x))

    # Vertical positioning: face should sit naturally at ~35% from top of crop
    headroom_offset = int(target_h * 0.35)
    crop_y = int(f_cy - headroom_offset)
    crop_y = max(0, min(h_img - target_h, crop_y))

    return {
        "x": int(crop_x),
        "y": int(crop_y),
        "w": int(target_w),
        "h": int(target_h)
    }

def compute_crops_for_layout(layout_type, faces, w_img, h_img):
    """
    Generates exact crop bounding boxes for 1, 2, 3, 4, and 5 person layouts:
    - single_face: Fullscreen vertical 9:16 (1080x1920) centered on face.
    - two_grid: 2-grid (top 1080x960, bottom 1080x960), tightly cropped to each person.
    - three_grid: Top 1 (1080x960) on center/prominent face, Bottom 2 (540x960 each) on left & right faces.
    - four_grid: 4-grid (2 top 540x960, 2 bottom 540x960).
    - five_grid: 5-grid (2 top 540x960, 3 bottom 360x960).
    """
    crops = []

    if layout_type == "single_face":
        # 1 face -> Fullscreen 9:16 (Aspect Ratio 9/16 = 0.5625)
        f = faces[0] if faces else {"cx": w_img // 2, "cy": int(h_img * 0.4), "w": int(w_img * 0.18), "h": int(h_img * 0.3)}
        crops.append(compute_tight_crop(f, 9.0 / 16.0, w_img, h_img))

    elif layout_type == "two_grid":
        # 2 faces -> Top 1080x960 (AR 1.125), Bottom 1080x960 (AR 1.125)
        f1 = faces[0] if len(faces) > 0 else {"cx": int(w_img * 0.28), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}
        f2 = faces[1] if len(faces) > 1 else {"cx": int(w_img * 0.72), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}

        crop_top = compute_tight_crop(f1, 1080.0 / 960.0, w_img, h_img)
        crop_bot = compute_tight_crop(f2, 1080.0 / 960.0, w_img, h_img)
        crops.append(crop_top)
        crops.append(crop_bot)

    elif layout_type == "three_grid":
        # 3 faces -> "Atas 1, Bawah 2"
        # Top 1080x960 (AR 1.125), Bottom-Left 540x960 (AR 9/16), Bottom-Right 540x960 (AR 9/16)
        if len(faces) >= 3:
            # Put the middle face on top, left face on bottom-left, right face on bottom-right
            f_top = faces[1]
            f_bl = faces[0]
            f_br = faces[2]
        elif len(faces) == 2:
            f_top = faces[0]
            f_bl = faces[1]
            f_br = {"cx": int(w_img * 0.75), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}
        else:
            f_top = faces[0] if faces else {"cx": int(w_img * 0.5), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}
            f_bl = {"cx": int(w_img * 0.25), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}
            f_br = {"cx": int(w_img * 0.75), "cy": int(h_img * 0.4), "w": int(w_img * 0.15), "h": int(h_img * 0.25)}

        crop_top = compute_tight_crop(f_top, 1080.0 / 960.0, w_img, h_img)
        crop_bl = compute_tight_crop(f_bl, 540.0 / 960.0, w_img, h_img)
        crop_br = compute_tight_crop(f_br, 540.0 / 960.0, w_img, h_img)
        crops.extend([crop_top, crop_bl, crop_br])

    elif layout_type == "four_grid":
        # 4 faces -> Quad 4-Grid (2 Atas, 2 Bawah, each 540x960, AR 9/16)
        for i in range(4):
            if i < len(faces):
                f = faces[i]
            else:
                f = {"cx": int(w_img * (0.15 + 0.23 * i)), "cy": int(h_img * 0.4), "w": int(w_img * 0.14), "h": int(h_img * 0.24)}
            crops.append(compute_tight_crop(f, 540.0 / 960.0, w_img, h_img))

    elif layout_type == "five_grid":
        # 5 faces -> Top 2 (540x960 each, AR 9/16), Bottom 3 (360x960 each, AR 360/960 = 0.375)
        for i in range(2):
            f = faces[i] if i < len(faces) else {"cx": int(w_img * (0.28 + 0.44 * i)), "cy": int(h_img * 0.4), "w": int(w_img * 0.14), "h": int(h_img * 0.24)}
            crops.append(compute_tight_crop(f, 540.0 / 960.0, w_img, h_img))

        for j in range(2, 5):
            idx = j
            f = faces[idx] if idx < len(faces) else {"cx": int(w_img * (0.18 + 0.32 * (j - 2))), "cy": int(h_img * 0.4), "w": int(w_img * 0.12), "h": int(h_img * 0.22)}
            crops.append(compute_tight_crop(f, 360.0 / 960.0, w_img, h_img))

    else:
        # standard 9:16 center crop
        target_w = int(round(h_img * 9.0 / 16.0))
        target_w = target_w - (target_w % 2)
        cx = max(0, (w_img - target_w) // 2)
        crops.append({"x": cx, "y": 0, "w": target_w, "h": h_img})

    return crops

def analyze_podcast_video(video_path, start_time, end_time, mode="podcast_dynamic", diarization_json_path=None):
    """
    Main analysis pipeline:
    1. Extract sampled frames across start_time to end_time.
    2. Detect scene cut boundaries using frame difference metrics to snap timestamps accurately.
    3. Detect faces per frame with Deep Learning Caffe SSD detector.
    4. Group shots into segments, assign layout (single_face, two_grid, three_grid, four_grid, five_grid).
    5. Compute precise crop bounding boxes for each face in each segment.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise Exception(f"Cannot open video: {video_path}")

    w_img = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920)
    h_img = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1080)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    cap.release()

    detector = load_face_detector()
    if detector is None:
        return {
            "video_width": w_img,
            "video_height": h_img,
            "mode": mode,
            "segments": [{
                "start": float(start_time),
                "end": float(end_time),
                "type": "standard",
                "faces_count": 0,
                "crops": [{"x": (w_img - int(h_img * 9 / 16)) // 2, "y": 0, "w": int(h_img * 9 / 16), "h": h_img}]
            }]
        }

    # Load speaker diarization if provided
    diarization_data = []
    if diarization_json_path and os.path.exists(diarization_json_path):
        try:
            with open(diarization_json_path, 'r', encoding='utf-8') as f:
                d_json = json.load(f)
                diarization_data = d_json.get("utterances", []) or d_json.get("words", [])
        except Exception as e:
            sys.stderr.write(f"Diarization load failed: {e}\n")

    # Ultra-fast sampled frame extraction via FFmpeg
    ffmpeg_bin = "ffmpeg"
    for b in ["/app/bin/ffmpeg", "./bin/ffmpeg", "ffmpeg"]:
        if os.path.exists(b):
            ffmpeg_bin = b
            break

    temp_dir = tempfile.mkdtemp(prefix="podcast_frames_")
    duration = max(1.0, end_time - start_time)
    # Sample at 2 frames per second (0.5s resolution) for precise cut alignment
    sample_rate = 2.0 if duration <= 60 else 1.0

    cmd = [
        ffmpeg_bin, "-y",
        "-thread_queue_size", "1024",
        "-ss", str(start_time),
        "-to", str(end_time),
        "-i", video_path,
        "-vf", f"fps={sample_rate},scale=640:-1",
        "-q:v", "4",
        os.path.join(temp_dir, "f_%05d.jpg")
    ]

    samples = []
    prev_gray = None
    step = 1.0 / sample_rate

    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        frame_files = sorted(glob.glob(os.path.join(temp_dir, "f_*.jpg")))

        for idx, f_path in enumerate(frame_files):
            cur_t = min(end_time, start_time + idx * step)
            frame = cv2.imread(f_path)
            if frame is None:
                continue

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            # Detect scene cut / camera shot change using mean absolute difference
            is_scene_cut = False
            if prev_gray is not None:
                diff = np.mean(np.abs(gray.astype(np.int16) - prev_gray.astype(np.int16)))
                if diff > 26.0:  # Significant scene change threshold
                    is_scene_cut = True
            prev_gray = gray

            faces = detect_faces_in_frame(detector, frame, w_img, h_img)

            active_speaker = None
            if mode == "podcast_speaker" and diarization_data:
                for item in diarization_data:
                    if item.get("start", 0) <= cur_t <= item.get("end", 0):
                        active_speaker = item.get("speaker")
                        break

            samples.append({
                "t": round(cur_t, 2),
                "faces": faces,
                "face_count": len(faces),
                "speaker": active_speaker,
                "is_scene_cut": is_scene_cut
            })
    except Exception as e:
        sys.stderr.write(f"FFmpeg frame extraction error: {e}\n")
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

    if not samples:
        return {
            "video_width": w_img,
            "video_height": h_img,
            "mode": mode,
            "segments": [{
                "start": float(start_time),
                "end": float(end_time),
                "type": "standard",
                "faces_count": 0,
                "crops": [{"x": (w_img - int(h_img * 9 / 16)) // 2, "y": 0, "w": int(h_img * 9 / 16), "h": h_img}]
            }]
        }

    # Assign layout type per sample
    for s in samples:
        fc = s["face_count"]
        spk = s.get("speaker")

        if mode == "podcast_speaker" and spk is not None and fc > 1:
            # Map speaker index to face horizontally
            target_face_idx = min(spk, fc - 1)
            s["layout"] = "single_face"
            s["target_faces"] = [s["faces"][target_face_idx]]
        else:
            if fc == 1:
                s["layout"] = "single_face"
                s["target_faces"] = s["faces"]
            elif fc == 2:
                s["layout"] = "two_grid"
                s["target_faces"] = s["faces"]
            elif fc == 3:
                s["layout"] = "three_grid"
                s["target_faces"] = s["faces"]
            elif fc == 4:
                s["layout"] = "four_grid"
                s["target_faces"] = s["faces"][:4]
            elif fc >= 5:
                s["layout"] = "five_grid"
                s["target_faces"] = s["faces"][:5]
            else:
                s["layout"] = "standard"
                s["target_faces"] = []

    # Cluster samples into contiguous segments, aligning tightly to scene cut boundaries
    raw_segments = []
    cur_layout = samples[0]["layout"]
    cur_faces = samples[0]["target_faces"]
    cur_start = start_time

    for i in range(1, len(samples)):
        s = samples[i]
        layout_changed = (s["layout"] != cur_layout)
        scene_cut = s.get("is_scene_cut", False)

        # Trigger transition if layout changed OR camera cut into different face composition
        if layout_changed or (scene_cut and s["layout"] != "standard"):
            raw_segments.append({
                "start": cur_start,
                "end": s["t"],
                "layout": cur_layout,
                "faces": cur_faces
            })
            cur_layout = s["layout"]
            cur_faces = s["target_faces"]
            cur_start = s["t"]

    raw_segments.append({
        "start": cur_start,
        "end": end_time,
        "layout": cur_layout,
        "faces": cur_faces
    })

    # Smoothing pass:
    # 1. Merge short transient fluctuations (< 1.0s) unless it is a scene cut.
    # 2. If a segment has 0 faces between two 2-grid segments, maintain 2-grid rather than collapsing to standard.
    smoothed = []
    min_seg_dur = 1.0

    for i, seg in enumerate(raw_segments):
        dur = seg["end"] - seg["start"]
        if dur < min_seg_dur and smoothed:
            # Merge with previous
            smoothed[-1]["end"] = seg["end"]
        elif smoothed and smoothed[-1]["layout"] == seg["layout"]:
            # Merge consecutive identical layout types
            smoothed[-1]["end"] = seg["end"]
            # If current segment has faces while previous didn't, update faces
            if len(seg["faces"]) > len(smoothed[-1]["faces"]):
                smoothed[-1]["faces"] = seg["faces"]
        else:
            # If segment has standard layout (0 faces) but sits between multi-face shots, borrow faces
            if seg["layout"] == "standard" and smoothed and smoothed[-1]["layout"] in ["two_grid", "three_grid", "single_face"] and dur < 2.5:
                seg["layout"] = smoothed[-1]["layout"]
                seg["faces"] = smoothed[-1]["faces"]
            smoothed.append(seg)

    if not smoothed:
        smoothed = raw_segments

    # Build final segment JSON with exact crop bounding boxes
    final_segments = []
    for seg in smoothed:
        crops = compute_crops_for_layout(seg["layout"], seg["faces"], w_img, h_img)
        final_segments.append({
            "start": round(seg["start"], 2),
            "end": round(seg["end"], 2),
            "type": seg["layout"],
            "faces_count": len(seg["faces"]),
            "crops": crops
        })

    return {
        "video_width": w_img,
        "video_height": h_img,
        "mode": mode,
        "segments": final_segments
    }

if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(json.dumps({"error": "Usage: podcast_layout.py <video_path> <start_time> <end_time> [mode] [diarization_json]"}))
        sys.exit(1)

    v_path = sys.argv[1]
    s_time = float(sys.argv[2])
    e_time = float(sys.argv[3])
    p_mode = sys.argv[4] if len(sys.argv) > 4 else "podcast_dynamic"
    d_path = sys.argv[5] if len(sys.argv) > 5 else None

    try:
        res = analyze_podcast_video(v_path, s_time, e_time, p_mode, d_path)
        print(json.dumps(res))
    except Exception as err:
        sys.stderr.write(f"Podcast layout error: {err}\n")
        print(json.dumps({
            "video_width": 1920,
            "video_height": 1080,
            "mode": p_mode,
            "segments": [{
                "start": s_time,
                "end": e_time,
                "type": "standard",
                "faces_count": 0,
                "crops": [{"x": 420, "y": 0, "w": 608, "h": 1080}]
            }]
        }))
