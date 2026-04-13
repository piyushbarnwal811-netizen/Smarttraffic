from flask import Flask, jsonify, send_from_directory, request
from flask_cors import CORS
from pathlib import Path
import random

from yolo_detector import YoloTrafficDetector, LANES

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
CORS(app)

state = {
    "lanes": {lane: random.randint(20, 60) for lane in LANES},
    "last_green": "lane1"
}

detector = YoloTrafficDetector()


def clamp(value, low, high):
    return max(low, min(high, value))


def compute_signal_time(count):
    time = 8 + (count * 0.8)
    if time < 12:
        time = 12
    elif time > 45:
        time = 45
    return int(time)


def parse_int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


@app.route("/")
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:filename>")
def serve_static(filename):
    file_path = FRONTEND_DIR / filename
    if file_path.exists():
        return send_from_directory(FRONTEND_DIR, filename)
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route('/traffic-data')
def traffic_data():
    lanes = state["lanes"]

    congestion = clamp(parse_int(request.args.get("congestion"), 35), 0, 100)
    priority_on = request.args.get("priority", "0") == "1"
    priority_weight = clamp(parse_int(request.args.get("priority_weight"), 4), 1, 8)

    congestion_factor = 1 + (congestion / 100) * 1.6

    arrivals = {}
    priority = {lane: 0 for lane in LANES}
    for lane in LANES:
        base_min = int(2 * congestion_factor)
        base_max = int(12 * congestion_factor)
        arrivals[lane] = random.randint(base_min, max(base_min, base_max))
        lanes[lane] += arrivals[lane]

        if priority_on and random.random() < (0.15 + congestion / 300):
            priority[lane] = random.randint(1, 2)

    effective_load = {}
    for lane in LANES:
        effective_load[lane] = lanes[lane] + (priority[lane] * priority_weight)

    green_signal = max(effective_load, key=effective_load.get)

    signal_time = {lane: compute_signal_time(lanes[lane]) for lane in LANES}

    cycle_time = signal_time[green_signal]
    throughput = max(3, int(cycle_time / 2))
    departed = min(lanes[green_signal], throughput)
    lanes[green_signal] = max(0, lanes[green_signal] - departed)

    state["last_green"] = green_signal

    return jsonify({
        "vehicles": lanes,
        "signal_time": signal_time,
        "green_signal": green_signal,
        "meta": {
            "arrivals": arrivals,
            "priority": priority,
            "priority_weight": priority_weight,
            "departed": departed,
            "total_vehicles": sum(lanes.values()),
            "cycle_time": cycle_time,
            "throughput": throughput,
            "congestion": congestion
        }
    })


@app.route('/vision-data', methods=['POST'])
def vision_data():
    payload = request.get_json(silent=True) or {}
    image_data = payload.get("image")
    if not image_data:
        return jsonify({"error": "No image provided"}), 400

    image = detector.decode_image(image_data)
    if image is None:
        return jsonify({"error": "Invalid image"}), 400

    vision = detector.detect(image)

    return jsonify({
        "vehicles": vision.counts,
        "signal_time": vision.signal_time,
        "green_signal": vision.green_signal,
        "meta": {
            "total_vehicles": vision.total_vehicles,
            "congestion": 0,
            "roi": detector.rois
        }
    })


@app.route('/roi', methods=['GET'])
def get_roi():
    return jsonify({"roi": detector.rois})


@app.route('/roi', methods=['POST'])
def set_roi():
    payload = request.get_json(silent=True) or {}
    roi = payload.get("roi")
    if not isinstance(roi, dict):
        return jsonify({"error": "Invalid ROI"}), 400

    for lane, box in roi.items():
        if lane not in LANES:
            return jsonify({"error": "Invalid lane"}), 400
        if not (isinstance(box, (list, tuple)) and len(box) == 4):
            return jsonify({"error": "Invalid box"}), 400
        x1, y1, x2, y2 = box
        if not (0 <= x1 <= 1 and 0 <= y1 <= 1 and 0 <= x2 <= 1 and 0 <= y2 <= 1):
            return jsonify({"error": "Box out of range"}), 400

    for lane, box in roi.items():
        detector.rois[lane] = tuple(box)

    return jsonify({"ok": True, "roi": detector.rois})


@app.route('/roi/reset', methods=['POST'])
def reset_roi():
    detector.reset_rois()
    return jsonify({"ok": True, "roi": detector.rois})


if __name__ == '__main__':
    app.run(debug=True, host="0.0.0.0", port=5000)
