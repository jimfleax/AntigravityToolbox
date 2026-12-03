/**
 * Triggers a browser file download for a given URL.
 * @param {string} url
 * @param {string} [filename]
 */
export function downloadUrlFile(url, filename) {
  if (!url || typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = url;
  if (filename) {
    anchor.download = filename;
  }
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    document.body.removeChild(anchor);
  }
}

/**
 * Triggers a browser file download for an in-memory Blob and revokes the object URL cleanly.
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlobFile(blob, filename) {
  if (!blob || typeof document === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  try {
    downloadUrlFile(objectUrl, filename);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
