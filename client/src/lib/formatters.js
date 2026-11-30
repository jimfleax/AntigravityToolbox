/**
 * Returns dynamic greeting based on current local hour.
 * @param {Date} [now]
 * @returns {string}
 */
export function getDynamicGreeting(now = new Date()) {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }
  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }
  return "Good evening";
}

/**
 * Returns human-friendly relative time string.
 * @param {string | number | Date} inputDate
 * @returns {string}
 */
export function formatRelativeTime(inputDate) {
  if (!inputDate) return "Unknown";
  const date = new Date(inputDate);
  if (isNaN(date.getTime())) return "Invalid date";

  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 30) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year:
      date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  });
}

/**
 * Formats a date into a clean timestamp string (e.g., "Nov 12, 2026, 6:35 PM").
 * @param {string | number | Date} inputDate
 * @returns {string}
 */
export function formatDate(inputDate) {
  if (!inputDate) return "";
  const date = new Date(inputDate);
  if (isNaN(date.getTime())) return "";

  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Formats duration in milliseconds into compact readable string (e.g., "4m 12s").
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  if (typeof ms !== "number" || isNaN(ms) || ms < 0) return "0s";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

/**
 * Formats file size in bytes into human-readable string (e.g., "420 B", "24.5 KB", "1.2 MB").
 * Accepts number, bigint, or numeric string safely.
 * @param {number | bigint | string} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const numeric =
    typeof bytes === "bigint"
      ? Number(bytes)
      : typeof bytes === "string"
        ? Number(bytes)
        : bytes;
  if (typeof numeric !== "number" || isNaN(numeric) || numeric <= 0)
    return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = numeric;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size < 10 && unitIndex > 0 ? size.toFixed(1) : Math.round(size)} ${units[unitIndex]}`;
}
