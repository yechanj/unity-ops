import imageCompression from "browser-image-compression";

// 긴 변 1600px, 약 300KB 이하 JPEG 로 압축 (저장공간 절약)
export async function compressPhoto(file: File): Promise<Blob> {
  return imageCompression(file, {
    maxWidthOrHeight: 1600,
    maxSizeMB: 0.3,
    initialQuality: 0.8,
    fileType: "image/jpeg",
    useWebWorker: true,
  });
}
