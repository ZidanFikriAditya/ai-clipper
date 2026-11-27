#!/usr/bin/env python3
"""
FFmpeg + PySceneDetect Scene & Keyframe Extractor for Hybrid AI Highlight Detection.
Detects visual scene boundaries and extracts compact 512px keyframe JPEGs
prioritizing high-energy audio timestamps and diverse scene transitions.
"""
import sys
import os
import json
import cv2


def extract_keyframe(cap, fps, total_frames, timestamp_sec, out_path, max_width=512):
    frame_idx = int(max(0, min(total_frames - 1, timestamp_sec * fps)))
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
    ret, frame = cap.read()
    if not ret or frame is None:
        return False
    h, w = frame.shape[:2]
    if w > max_width:
        scale = max_width / float(w)
        frame = cv2.resize(frame, (max_width, int(h * scale)), interpolation=cv2.INTER_AREA)
    cv2.imwrite(out_path, frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
    return os.path.exists(out_path)


def detect_with_pyscenedetect(video_path, duration_sec):
    from scenedetect import open_video, SceneManager, ContentDetector

    video = open_video(video_path)
    scene_manager = SceneManager()
    scene_manager.auto_downscale = True
    scene_manager.add_detector(ContentDetector(threshold=27.0, min_scene_len=30))

    # For long videos (>15 min), use frame_skip to keep CPU/time bounded
    frame_skip = 3 if duration_sec > 900 else (1 if duration_sec > 300 else 0)
    scene_manager.detect_scenes(video, frame_skip=frame_skip, show_progress=False)
    scene_list = scene_manager.get_scene_list()

    scenes = []
    for start_tc, end_tc in scene_list:
        s = round(start_tc.get_seconds(), 2)
        e = round(end_tc.get_seconds(), 2)
        if e > s:
            scenes.append({
                "start": s,
                "end": e,
                "duration": round(e - s, 2)
            })
    return scenes


def detect_with_opencv_fallback(cap, fps, total_frames, duration_sec):
    # Sample every 2 seconds and detect histogram jumps
    scenes = []
    step_frames = max(1, int(fps * 2.0))
    prev_hist = None
    last_cut = 0.0

    for f_idx in range(0, total_frames, step_frames):
        cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
        ret, frame = cap.read()
        if not ret:
            break
        small = cv2.resize(frame, (160, 90))
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [16, 16], [0, 180, 0, 256])
        cv2.normalize(hist, hist)
        t = round(f_idx / fps, 2)
        if prev_hist is not None:
            diff = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA)
            if diff > 0.35 and (t - last_cut) >= 4.0:
                scenes.append({
                    "start": round(last_cut, 2),
                    "end": t,
                    "duration": round(t - last_cut, 2)
                })
                last_cut = t
        prev_hist = hist

    if duration_sec - last_cut >= 2.0:
        scenes.append({
            "start": round(last_cut, 2),
            "end": round(duration_sec, 2),
            "duration": round(duration_sec - last_cut, 2)
        })
    return scenes


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: scene_detector.py <video_path> <output_dir> [max_keyframes] [priority_timestamps_json]"}))
        sys.exit(1)

    video_path = sys.argv[1]
    output_dir = sys.argv[2]
    max_keyframes = int(sys.argv[3]) if len(sys.argv) > 3 else 10
    priority_timestamps = []
    if len(sys.argv) > 4:
        try:
            priority_timestamps = json.loads(sys.argv[4])
        except Exception:
            priority_timestamps = []

    os.makedirs(output_dir, exist_ok=True)

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(json.dumps({"error": f"Cannot open video: {video_path}"}))
        sys.exit(1)

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_sec = total_frames / fps if fps > 0 else 60.0

    engine = "pyscenedetect"
    scenes = []
    try:
        scenes = detect_with_pyscenedetect(video_path, duration_sec)
    except Exception as e:
        sys.stderr.write(f"[scene_detector] PySceneDetect fallback ({e})\n")
        engine = "opencv_fallback"
        scenes = detect_with_opencv_fallback(cap, fps, total_frames, duration_sec)

    if not scenes:
        scenes = [{"start": 0.0, "end": round(duration_sec, 2), "duration": round(duration_sec, 2)}]

    # Choose keyframe timestamps:
    # 1) Prioritize audio energy peak timestamps (up to half of max_keyframes)
    # 2) Fill remaining slots evenly from detected scenes
    selected_points = []
    used_times = []

    def is_far_enough(t, min_gap=4.0):
        return all(abs(t - ut) >= min_gap for ut in used_times)

    for pt in priority_timestamps[: max(1, max_keyframes // 2)]:
        t = float(pt)
        if 0.0 <= t < duration_sec and is_far_enough(t, 4.0):
            # Find matching scene index
            s_idx = 0
            for idx, sc in enumerate(scenes):
                if sc["start"] <= t <= sc["end"]:
                    s_idx = idx
                    break
            selected_points.append((t, s_idx))
            used_times.append(t)

    if len(selected_points) < max_keyframes and len(scenes) > 0:
        needed = max_keyframes - len(selected_points)
        step = max(1, len(scenes) // max(1, needed))
        for idx in range(0, len(scenes), step):
            if len(selected_points) >= max_keyframes:
                break
            sc = scenes[idx]
            mid_t = round(sc["start"] + min(2.0, sc["duration"] * 0.35), 2)
            if is_far_enough(mid_t, 3.0):
                selected_points.append((mid_t, idx))
                used_times.append(mid_t)

    # Sort keyframes chronologically
    selected_points.sort(key=lambda x: x[0])

    keyframes = []
    for k_idx, (t, s_idx) in enumerate(selected_points):
        out_path = os.path.join(output_dir, f"kf_{k_idx:02d}_{int(t)}s.jpg")
        if extract_keyframe(cap, fps, total_frames, t, out_path):
            keyframes.append({
                "timestamp": round(t, 2),
                "sceneIndex": s_idx,
                "imagePath": out_path
            })

    cap.release()

    # Cap scenes returned to keep prompt compact (max 80 scenes)
    print(json.dumps({
        "engine": engine,
        "totalScenes": len(scenes),
        "scenes": scenes[:80],
        "keyframes": keyframes
    }))


if __name__ == "__main__":
    main()
