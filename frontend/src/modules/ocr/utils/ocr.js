import { createWorker, PSM } from "tesseract.js";
let workerPromise = null;
async function getWorker() {
    if (!workerPromise) {
        workerPromise = (async () => {
            const worker = await createWorker("eng", 1, { logger: () => { } });
            await worker.setParameters({
                // PSM 6 = "one block of text": best for bills where every row is a line.
                tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
                // keep the gaps between columns (name | qty | rate | amount)
                preserve_interword_spaces: "1",
            });
            return worker;
        })();
    }
    return workerPromise;
}
/**
 * Draws the image at a given scale in grayscale with a light contrast boost.
 *
 * Why NOT blow every image up to 2800px any more: dot-matrix and thermal
 * receipts are printed with tiny separate dots. When such a small image is
 * enlarged a lot, the dots drift apart and Tesseract starts reading 0 as 8/6/9.
 * Small bills read best at about 1x-1.25x; big phone photos are fine as they are.
 */
async function render(img, scale) {
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx)
        throw new Error("Could not get canvas context");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    const contrast = 1.25;
    for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const c = Math.min(255, Math.max(0, (gray - 128) * contrast + 128));
        d[i] = d[i + 1] = d[i + 2] = c;
    }
    ctx.putImageData(imageData, 0, 0);
    return new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas toBlob failed"))), "image/png", 1.0);
    });
}
function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not open the image.")); };
        img.src = url;
    });
}
/** Which scales to try, depending on how big the picture is. */
function candidateScales(img) {
    const longest = Math.max(img.width, img.height);
    if (longest < 1000)
        return [1, 1.25, 1.6]; // small receipt scans: stay close to original size
    if (longest <= 2600)
        return [1]; // normal size: leave it alone
    return [2600 / longest, 1800 / longest]; // huge photo: bring it down
}
/**
 * Self-check score for one OCR reading: on a real bill row, quantity x rate = amount.
 * The reading with more rows that "add up" is the better reading, so we use that to pick between passes.
 */
export function arithmeticScore(text) {
    let good = 0;
    for (const line of text.split("\n")) {
        const nums = [...line.replace(/(\d),(\d)/g, "$1.$2").matchAll(/\d+\.\d{2,3}/g)].map((m) => parseFloat(m[0]));
        if (nums.length < 3)
            continue;
        const [q, r, a] = nums.slice(-3);
        if (Math.abs(q * r - a) <= Math.max(0.05, 0.005 * a))
            good++;
    }
    return good;
}
export async function runOcr(file, onProgress) {
    const worker = await getWorker();
    if (onProgress)
        onProgress(0);
    const img = await loadImage(file);
    const scales = candidateScales(img);
    let best = null;
    for (let i = 0; i < scales.length; i++) {
        const blob = await render(img, scales[i]);
        const { data } = await worker.recognize(blob);
        const text = data.text || "";
        const score = arithmeticScore(text);
        const confidence = data.confidence ? data.confidence / 100 : 0;
        if (!best || score > best.score || (score === best.score && confidence > best.confidence)) {
            best = { text, confidence, score };
        }
        if (onProgress)
            onProgress((i + 1) / scales.length);
    }
    return { text: best?.text ?? "", confidence: best?.confidence ?? 0 };
}
/**
 * Gets the bill photo ready for the vision reader (normal way, no Tesseract).
 * Phone photos are huge (5-10 MB), so the picture is brought to a sensible size and sent as JPEG:
 * big enough to keep tiny print readable, small enough to upload fast. Tiny scans are enlarged a little.
 * Colours are kept as they are (the vision reader does better with the original than with a black-and-white copy).
 */
export async function prepareBillImage(file) {
    const img = await loadImage(file);
    const longest = Math.max(img.width, img.height);
    const MAX = 2000, MIN = 1200;
    const scale = longest > MAX ? MAX / longest : longest < MIN ? Math.min(2, MIN / longest) : 1;
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx)
        throw new Error("Could not get canvas context");
    ctx.fillStyle = "#ffffff"; // PNGs with see-through areas would turn black in JPEG otherwise
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas toBlob failed"))), "image/jpeg", 0.9));
    const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("Could not read the image."));
        r.readAsDataURL(blob);
    });
    return { image_base64: dataUrl.slice(dataUrl.indexOf(",") + 1), image_mime: "image/jpeg" };
}
export async function terminateOcr() {
    if (workerPromise) {
        const worker = await workerPromise;
        await worker.terminate();
        workerPromise = null;
    }
}