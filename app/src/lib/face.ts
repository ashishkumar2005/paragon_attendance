// Face recognition runs fully inside the browser. Photos never leave the device;
// only a 128-number "face fingerprint" (descriptor) is sent to the database.
import type { Student } from "./api";

type FaceApi = typeof import("@vladmandic/face-api");
let lib: Promise<FaceApi> | null = null;

export function loadFaceModels(): Promise<FaceApi> {
  lib ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    await (faceapi.tf as unknown as { ready: () => Promise<void> }).ready();
    const url = import.meta.env.BASE_URL + "models";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(url),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(url),
      faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ]);
    return faceapi;
  })();
  lib.catch(() => (lib = null));
  return lib;
}

export type Found = { box: { x: number; y: number; width: number; height: number }; descriptor: Float32Array };

export async function detectFaces(input: HTMLVideoElement | HTMLCanvasElement, inputSize = 416, minScore = 0.5): Promise<Found[]> {
  const faceapi = await loadFaceModels();
  const res = await faceapi
    .detectAllFaces(input, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: minScore }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();
  return res.map((r) => ({ box: r.detection.box, descriptor: r.descriptor }));
}

/**
 * The tiny detector is tuned to a face size relative to its input size: a close-up
 * photo is missed at a large input size, a far-away face at a small one. Tries
 * several sizes and returns the first result that found any face.
 */
export async function detectAnySize(input: HTMLVideoElement | HTMLCanvasElement, sizes = [416, 320, 608, 224], minScore = 0.5) {
  for (const s of sizes) {
    const f = await detectFaces(input, s, minScore);
    if (f.length) return f;
  }
  return [];
}

function distance(a: ArrayLike<number>, b: ArrayLike<number>) {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s);
}

/** Matches each found face to at most one student (closest first). Returns studentId per face index. */
export function matchFaces(found: Found[], students: Student[], threshold = 0.45) {
  const pairs: [number, number, number][] = [];
  found.forEach((f, i) =>
    students.forEach((s) => {
      let best = Infinity;
      for (const d of s.faces) best = Math.min(best, distance(d, f.descriptor));
      if (best <= threshold) pairs.push([best, i, s.id]);
    }),
  );
  pairs.sort((a, b) => a[0] - b[0]);
  const byFace = new Map<number, number>(), used = new Set<number>();
  for (const [, i, sid] of pairs) if (!byFace.has(i) && !used.has(sid)) { byFace.set(i, sid); used.add(sid); }
  return byFace;
}

/** Closest other student to this descriptor, to warn about enrolling the same face twice. */
export function closestOther(desc: ArrayLike<number>, students: Student[], exceptId: number) {
  let best: { s: Student; d: number } | null = null;
  for (const s of students) {
    if (s.id === exceptId) continue;
    for (const f of s.faces) { const d = distance(f, desc); if (!best || d < best.d) best = { s, d }; }
  }
  return best;
}

export function round(desc: ArrayLike<number>) {
  return Array.from(desc, (v) => Math.round(v * 1e5) / 1e5);
}

export function fileToCanvas(file: File, max = 1280): Promise<HTMLCanvasElement> {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("That file is not a usable photo.")); };
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas");
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c);
    };
    im.src = url;
  });
}

export function videoToCanvas(v: HTMLVideoElement) {
  const c = document.createElement("canvas");
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d")!.drawImage(v, 0, 0);
  return c;
}

export async function openCamera(deviceId?: string) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot use the camera. Open the site in Chrome or Edge over https.");
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 } } : { facingMode: "user", width: { ideal: 1280 } },
      audio: false,
    });
  } catch (e) {
    const n = (e as DOMException)?.name;
    if (n === "NotAllowedError") throw new Error("Camera permission is blocked. Allow the camera for this site in the browser's address bar, then try again.");
    if (n === "NotFoundError") throw new Error("No camera was found on this device.");
    if (n === "NotReadableError") throw new Error("The camera is being used by another app. Close it and try again.");
    throw new Error("Could not start the camera.");
  }
}

export async function listCameras() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); }
  catch { return []; }
}

export function stopStream(s: MediaStream | null) { s?.getTracks().forEach((t) => t.stop()); }

let ac: AudioContext | null = null;
export function beep() {
  try {
    ac ??= new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.15, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.25);
  } catch { /* sound is optional */ }
}
