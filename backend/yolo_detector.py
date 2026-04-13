from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Tuple

import base64
import cv2
import numpy as np
from ultralytics import YOLO


LANES = ("lane1", "lane2", "lane3", "lane4")
VEHICLE_CLASSES = {2, 3, 5, 7}  # car, motorcycle, bus, truck (COCO)


@dataclass
class VisionResult:
    counts: Dict[str, int]
    green_signal: str
    signal_time: Dict[str, int]
    total_vehicles: int


class YoloTrafficDetector:
    def __init__(self, model_path: str = "yolov8n.pt"):
        self._model = YOLO(model_path)
        self.last_green = "lane1"
        self.rois: Dict[str, Tuple[float, float, float, float]] = {
            "lane3": (0.35, 0.0, 0.65, 0.35),
            "lane4": (0.35, 0.65, 0.65, 1.0),
            "lane1": (0.0, 0.35, 0.35, 0.65),
            "lane2": (0.65, 0.35, 1.0, 0.65),
        }

    def set_rois(self, roi_map: Dict[str, Tuple[float, float, float, float]]):
        self.rois.update(roi_map)

    def reset_rois(self):
        self.rois = {
            "lane3": (0.35, 0.0, 0.65, 0.35),
            "lane4": (0.35, 0.65, 0.65, 1.0),
            "lane1": (0.0, 0.35, 0.35, 0.65),
            "lane2": (0.65, 0.35, 1.0, 0.65),
        }

    @staticmethod
    def decode_image(data_url: str) -> np.ndarray | None:
        if "," in data_url:
            data_url = data_url.split(",", 1)[1]
        image_bytes = base64.b64decode(data_url)
        image_array = np.frombuffer(image_bytes, np.uint8)
        return cv2.imdecode(image_array, cv2.IMREAD_COLOR)

    def _assign_lane(self, cx: float, cy: float) -> str | None:
        for lane, (x1, y1, x2, y2) in self.rois.items():
            if x1 <= cx <= x2 and y1 <= cy <= y2:
                return lane
        return None

    @staticmethod
    def _compute_signal_time(count: int) -> int:
        time = 8 + (count * 0.8)
        if time < 12:
            time = 12
        elif time > 45:
            time = 45
        return int(time)

    def _choose_green(self, counts: Dict[str, int]) -> str:
        max_count = max(counts.values())
        candidates = [lane for lane, value in counts.items() if value == max_count]
        if self.last_green in candidates:
            return self.last_green
        return candidates[0]

    def detect(self, image: np.ndarray) -> VisionResult:
        results = self._model(image, verbose=False)[0]
        counts = {lane: 0 for lane in LANES}

        if results.boxes is not None:
            h, w = image.shape[:2]
            for box in results.boxes:
                cls_id = int(box.cls[0])
                conf = float(box.conf[0])
                if cls_id not in VEHICLE_CLASSES:
                    continue
                if conf < 0.3:
                    continue

                x1, y1, x2, y2 = box.xyxy[0].tolist()
                cx = ((x1 + x2) / 2) / w
                cy = ((y1 + y2) / 2) / h
                lane = self._assign_lane(cx, cy)
                if lane:
                    counts[lane] += 1

        green_signal = self._choose_green(counts)
        self.last_green = green_signal
        signal_time = {lane: self._compute_signal_time(counts[lane]) for lane in LANES}
        total_vehicles = sum(counts.values())

        return VisionResult(
            counts=counts,
            green_signal=green_signal,
            signal_time=signal_time,
            total_vehicles=total_vehicles,
        )
