export const LOOPBACK_ORIGIN_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/**
 * Validates that an HTTP Origin string is strictly a loopback URL without userinfo and with a valid port.
 * @param {unknown} origin
 * @returns {boolean}
 */
export function isLoopbackOrigin(origin) {
  if (typeof origin !== "string" || !LOOPBACK_ORIGIN_REGEX.test(origin)) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.username !== "" || parsed.password !== "") {
      return false;
    }
    if (parsed.port !== "") {
      const portNum = Number(parsed.port);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
