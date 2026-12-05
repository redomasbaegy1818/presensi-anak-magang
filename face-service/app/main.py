from __future__ import annotations

from contextlib import asynccontextmanager
import hmac
from pathlib import Path
import cv2
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
import numpy as np
from app.alignment import align_face_112
from app.config import settings
from app.liveness import estimate_yaw_score
from app.quality import evaluate_detected_faces
from app.recognition import FaceRecognizer
from app.scrfd import SCRFDDetector

MAX_IMAGE_BYTES = 5 * 1024 * 1024
BASE_DIR = Path(__file__).resolve().parent.parent


def _resolve_model_path(raw_path: str) -> Path:
    candidate = Path(raw_path)
    return candidate if candidate.is_absolute() else (BASE_DIR / candidate).resolve()


@asynccontextmanager
async def lifespan(app: FastAPI):
    scrfd_path = _resolve_model_path(settings.scrfd_model_path)
    recognition_path = _resolve_model_path(settings.recognition_model_path)

    app.state.scrfd_detector = (
        SCRFDDetector(scrfd_path) if scrfd_path.is_file() else None
    )
    app.state.face_recognizer = (
        FaceRecognizer(recognition_path) if recognition_path.is_file() else None
    )
    app.state.detector_name = scrfd_path.stem
    yield
    app.state.scrfd_detector = None
    app.state.face_recognizer = None


app = FastAPI(
    title="Magang Presensi Face Service",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


def _verify_internal_token(x_service_token: str | None) -> None:
    expected = settings.face_service_token
    if not expected or "REPLACE_WITH" in expected:
        raise HTTPException(
            status_code=503,
            detail="Internal face service token is not configured.",
        )
    if not x_service_token or not hmac.compare_digest(x_service_token, expected):
        raise HTTPException(status_code=401, detail="Unauthorized internal caller.")


async def _decode_uploaded_image(image: UploadFile) -> np.ndarray:
    raw_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    if not raw_bytes or len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Invalid or oversized image.")

    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    image_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if image_bgr is None or image_bgr.size == 0:
        raise HTTPException(status_code=400, detail="Could not decode image.")
    return image_bgr


@app.get("/health")
def health():
    detector = getattr(app.state, "scrfd_detector", None)
    recognizer = getattr(app.state, "face_recognizer", None)
    return {
        "status": "ok",
        "service": "magang-presensi-face-service",
        "scrfdConfigured": detector is not None,
        "recognitionConfigured": recognizer is not None,
    }


@app.post("/internal/v1/face/detect")
async def detect_face(
    image: UploadFile = File(...),
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
):
    _verify_internal_token(x_service_token)

    detector: SCRFDDetector | None = getattr(app.state, "scrfd_detector", None)
    if detector is None:
        raise HTTPException(
            status_code=503,
            detail="Face detection model is not loaded.",
        )

    image_bgr = await _decode_uploaded_image(image)
    faces = detector.detect(image_bgr)
    assessment = evaluate_detected_faces(image_bgr, faces)

    return {
        "status": assessment.status,
        "reason": assessment.reason,
        "faceCount": assessment.face_count,
        "bbox": assessment.bbox_norm,
        "confidence": assessment.confidence,
        "yawScore": (
            estimate_yaw_score(
                ([f for f in faces if f.confidence >= 0.50] or faces)[0].keypoints
            )
            if assessment.status == "face_detected"
            else None
        ),
    }


def _check_pose_scrfd_only(
    image_bgr: np.ndarray,
    detector: SCRFDDetector,
) -> dict:
    img_h, img_w = image_bgr.shape[:2]
    faces = detector.detect(image_bgr)
    strong_faces = [f for f in faces if f.confidence >= 0.50]

    if len(strong_faces) == 0:
        return {
            "status": "no_face",
            "reason": "no_face",
            "faceCount": 0,
            "bbox": None,
            "yawScore": None,
        }
    if len(strong_faces) > 1:
        return {
            "status": "multiple_faces",
            "reason": "multiple_faces",
            "faceCount": len(strong_faces),
            "bbox": None,
            "yawScore": None,
        }

    face = strong_faces[0]
    bbox_norm = {
        "x": round(face.x1 / img_w, 4),
        "y": round(face.y1 / img_h, 4),
        "width": round((face.x2 - face.x1) / img_w, 4),
        "height": round((face.y2 - face.y1) / img_h, 4),
    }
    if (face.x2 - face.x1) / float(img_w) < 0.10:
        return {
            "status": "low_quality",
            "reason": "face_too_small",
            "faceCount": 1,
            "bbox": bbox_norm,
            "yawScore": None,
        }

    return {
        "status": "face_detected",
        "reason": "ok",
        "faceCount": 1,
        "bbox": bbox_norm,
        "yawScore": estimate_yaw_score(face.keypoints),
    }


@app.post("/internal/v1/face/pose-check")
async def check_face_pose_only(
    image: UploadFile = File(...),
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
):
    """Fast SCRFD-only pose check used for real-time liveness UI polling."""
    _verify_internal_token(x_service_token)

    detector: SCRFDDetector | None = getattr(app.state, "scrfd_detector", None)
    if detector is None:
        raise HTTPException(
            status_code=503,
            detail="Face detection model is not loaded.",
        )

    image_bgr = await _decode_uploaded_image(image)
    return _check_pose_scrfd_only(image_bgr, detector)


@app.post("/internal/v1/face/extract")
async def extract_face_embedding(
    image: UploadFile = File(...),
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
):
    _verify_internal_token(x_service_token)

    detector: SCRFDDetector | None = getattr(app.state, "scrfd_detector", None)
    recognizer: FaceRecognizer | None = getattr(app.state, "face_recognizer", None)
    if detector is None or recognizer is None:
        raise HTTPException(
            status_code=503,
            detail="Face detection or recognition model is not loaded.",
        )

    image_bgr = await _decode_uploaded_image(image)
    faces = detector.detect(image_bgr)
    assessment = evaluate_detected_faces(image_bgr, faces)

    if assessment.status != "face_detected":
        return {
            "status": assessment.status,
            "reason": assessment.reason,
            "faceCount": assessment.face_count,
            "bbox": assessment.bbox_norm,
            "confidence": assessment.confidence,
            "detectorName": getattr(app.state, "detector_name", "scrfd"),
            "modelName": recognizer.model_name,
            "embeddingDim": None,
            "embedding": None,
            "yawScore": None,
        }

    strong_faces = [f for f in faces if f.confidence >= 0.50]
    target_face = strong_faces[0] if strong_faces else faces[0]
    aligned = align_face_112(image_bgr, target_face.keypoints)
    embedding = recognizer.extract_embedding(aligned)

    return {
        "status": "face_detected",
        "reason": "ok",
        "faceCount": 1,
        "bbox": assessment.bbox_norm,
        "confidence": assessment.confidence,
        "detectorName": getattr(app.state, "detector_name", "scrfd"),
        "modelName": recognizer.model_name,
        "embeddingDim": len(embedding),
        "embedding": embedding,
        "yawScore": estimate_yaw_score(target_face.keypoints),
    }


def _analyze_pose_bgr(
    image_bgr: np.ndarray,
    detector: SCRFDDetector,
    recognizer: FaceRecognizer,
) -> dict:
    img_h, img_w = image_bgr.shape[:2]
    faces = detector.detect(image_bgr)
    strong_faces = [f for f in faces if f.confidence >= 0.50]

    base = {
        "modelName": recognizer.model_name,
        "embeddingDim": None,
        "embedding": None,
        "yawScore": None,
        "bbox": None,
        "confidence": None,
    }

    if len(strong_faces) == 0:
        return {**base, "status": "no_face", "reason": "no_face", "faceCount": 0}
    if len(strong_faces) > 1:
        return {
            **base,
            "status": "multiple_faces",
            "reason": "multiple_faces",
            "faceCount": len(strong_faces),
        }

    face = strong_faces[0]
    bbox_norm = {
        "x": round(face.x1 / img_w, 4),
        "y": round(face.y1 / img_h, 4),
        "width": round((face.x2 - face.x1) / img_w, 4),
        "height": round((face.y2 - face.y1) / img_h, 4),
    }
    if (face.x2 - face.x1) / float(img_w) < 0.10:
        return {
            **base,
            "status": "low_quality",
            "reason": "face_too_small",
            "faceCount": 1,
            "bbox": bbox_norm,
            "confidence": round(face.confidence, 4),
        }

    aligned = align_face_112(image_bgr, face.keypoints)
    embedding = recognizer.extract_embedding(aligned)

    return {
        "status": "face_detected",
        "reason": "ok",
        "faceCount": 1,
        "bbox": bbox_norm,
        "confidence": round(face.confidence, 4),
        "modelName": recognizer.model_name,
        "embeddingDim": len(embedding),
        "embedding": embedding,
        "yawScore": estimate_yaw_score(face.keypoints),
    }


@app.post("/internal/v1/face/pose")
async def analyze_face_pose(
    image: UploadFile = File(...),
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
):
    """Relaxed analysis for liveness challenge frames (head turned).

    Turned faces naturally fail the strict frontal quality gate, so this
    endpoint only requires exactly one clear face and returns its yaw score
    plus an embedding used to confirm the same person across frames.
    """
    _verify_internal_token(x_service_token)

    detector: SCRFDDetector | None = getattr(app.state, "scrfd_detector", None)
    recognizer: FaceRecognizer | None = getattr(app.state, "face_recognizer", None)
    if detector is None or recognizer is None:
        raise HTTPException(
            status_code=503,
            detail="Face detection or recognition model is not loaded.",
        )

    image_bgr = await _decode_uploaded_image(image)
    return _analyze_pose_bgr(image_bgr, detector, recognizer)


@app.post("/internal/v1/face/liveness-batch")
async def analyze_liveness_batch(
    images: list[UploadFile] = File(...),
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
):
    """Processes [center, ...turn_frames] in a single HTTP request."""
    _verify_internal_token(x_service_token)

    detector: SCRFDDetector | None = getattr(app.state, "scrfd_detector", None)
    recognizer: FaceRecognizer | None = getattr(app.state, "face_recognizer", None)
    if detector is None or recognizer is None:
        raise HTTPException(
            status_code=503,
            detail="Face detection or recognition model is not loaded.",
        )

    if len(images) < 2:
        raise HTTPException(status_code=400, detail="At least 2 images required.")

    center_bgr = await _decode_uploaded_image(images[0])
    center_faces = detector.detect(center_bgr)
    assessment = evaluate_detected_faces(center_bgr, center_faces)

    if assessment.status != "face_detected":
        center_result = {
            "status": assessment.status,
            "reason": assessment.reason,
            "faceCount": assessment.face_count,
            "bbox": assessment.bbox_norm,
            "confidence": assessment.confidence,
            "detectorName": getattr(app.state, "detector_name", "scrfd"),
            "modelName": recognizer.model_name,
            "embeddingDim": None,
            "embedding": None,
            "yawScore": None,
        }
    else:
        strong_faces = [f for f in center_faces if f.confidence >= 0.50]
        target_face = strong_faces[0] if strong_faces else center_faces[0]
        aligned = align_face_112(center_bgr, target_face.keypoints)
        embedding = recognizer.extract_embedding(aligned)
        center_result = {
            "status": "face_detected",
            "reason": "ok",
            "faceCount": 1,
            "bbox": assessment.bbox_norm,
            "confidence": assessment.confidence,
            "detectorName": getattr(app.state, "detector_name", "scrfd"),
            "modelName": recognizer.model_name,
            "embeddingDim": len(embedding),
            "embedding": embedding,
            "yawScore": estimate_yaw_score(target_face.keypoints),
        }

    turns = []
    for img in images[1:]:
        turn_bgr = await _decode_uploaded_image(img)
        pose = _check_pose_scrfd_only(turn_bgr, detector)
        turns.append({
            **pose,
            "modelName": recognizer.model_name,
            "embeddingDim": None,
            "embedding": None,
        })

    return {"center": center_result, "turns": turns}
