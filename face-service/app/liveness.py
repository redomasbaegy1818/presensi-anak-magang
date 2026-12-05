from __future__ import annotations

import numpy as np


def estimate_yaw_score(keypoints: np.ndarray) -> float:
    """Estimate horizontal head rotation from SCRFD 5-point landmarks.

    Keypoint order: left eye, right eye, nose, mouth left, mouth right
    (image coordinates, unmirrored camera frame).

    Returns the horizontal offset of the nose tip from the centre of the
    eye/mouth landmarks, normalised by the inter-eye distance:
      ~0      -> face looking straight at the camera
      > 0     -> nose shifted to image right (person turned to THEIR left)
      < 0     -> nose shifted to image left (person turned to THEIR right)

    A real 3D head produces a large shift when it turns because the nose
    protrudes from the face plane. A flat photo or screen rotated in front
    of the camera keeps all landmarks on one plane, so the ratio barely
    changes. This is the parallax cue used by the liveness challenge.
    """
    kps = np.asarray(keypoints, dtype=np.float64)
    if kps.shape != (5, 2):
        return 0.0

    left_eye, right_eye, nose, mouth_left, mouth_right = kps
    eye_distance = float(np.linalg.norm(right_eye - left_eye))
    if eye_distance < 1.0:
        return 0.0

    centre_x = float(
        (left_eye[0] + right_eye[0] + mouth_left[0] + mouth_right[0]) / 4.0
    )
    return round((float(nose[0]) - centre_x) / eye_distance, 4)
