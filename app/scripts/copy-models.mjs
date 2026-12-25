// Copies the three face-recognition models into public/models so the app
// serves them itself (no outside CDN needed).
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
const src = new URL("../node_modules/@vladmandic/face-api/model/", import.meta.url);
const dst = new URL("../public/models/", import.meta.url);
mkdirSync(dst, { recursive: true });
for (const m of ["tiny_face_detector_model", "face_landmark_68_tiny_model", "face_recognition_model"]) {
  for (const ext of ["-weights_manifest.json", ".bin"]) {
    const f = m + ext;
    if (!existsSync(new URL(f, dst))) copyFileSync(new URL(f, src), new URL(f, dst));
  }
}
console.log("Face models ready in public/models");
