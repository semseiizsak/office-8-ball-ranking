import type { FaceLandmarker } from '@mediapipe/tasks-vision';

/**
 * Face landmarks in the browser with MediaPipe Face Landmarker: 478 points on
 * the face, in photo pixels. The wasm runtime is served from /party/mediapipe;
 * the model comes from Google's model storage. Loaded once, on first use.
 */
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarker: Promise<FaceLandmarker> | null = null;
function getLandmarker() {
  if (!landmarker) {
    landmarker = (async () => {
      const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('/party/mediapipe');
      return FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 1,
      });
    })();
    landmarker.catch(() => {
      landmarker = null;
    });
  }
  return landmarker;
}

export type Pt = [number, number];
const cache = new Map<string, Promise<Pt[] | null>>();

/** Landmarks of the first face in the image, in its natural pixels; null when there is no face. */
export function detectFace(src: string, img: HTMLImageElement): Promise<Pt[] | null> {
  let hit = cache.get(src);
  if (!hit) {
    hit = getLandmarker().then((lm) => {
      const result = lm.detect(img);
      const face = result.faceLandmarks[0];
      if (!face) return null;
      return face.map((p) => [p.x * img.naturalWidth, p.y * img.naturalHeight] as Pt);
    });
    cache.set(src, hit);
    hit.catch(() => cache.delete(src));
  }
  return hit;
}

/* MediaPipe face mesh indices used for the gestures. */
export const L = {
  upperL: [246, 161, 160, 159, 158, 157, 173],
  lowerL: [7, 163, 144, 145, 153, 154, 155],
  upperR: [466, 388, 387, 386, 385, 384, 398],
  lowerR: [249, 390, 373, 374, 380, 381, 382],
  eyeCornersL: [33, 133],
  eyeCornersR: [263, 362],
  browL: [70, 63, 105, 66, 107],
  browR: [300, 293, 334, 296, 336],
  cornerL: 61,
  cornerR: 291,
  innerCornerL: 78,
  innerCornerR: 308,
  upperLipOut: [185, 40, 39, 37, 0, 267, 269, 270, 409],
  lowerLipOut: [146, 91, 181, 84, 17, 314, 405, 321, 375],
  upperLipIn: [191, 80, 81, 82, 13, 312, 311, 310, 415],
  lowerLipIn: [95, 88, 178, 87, 14, 317, 402, 318, 324],
  cheekL: [50, 205, 187, 123, 116, 117],
  cheekR: [280, 425, 411, 352, 345, 346],
  chin: [152, 148, 176, 149, 150, 377, 400, 378, 379, 199, 175, 200, 18, 83, 313, 201, 421, 32, 262],
  nose: [1, 4, 5, 6, 168, 197, 195, 2, 98, 327, 129, 358],
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
};
