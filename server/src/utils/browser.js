import { spawn } from 'node:child_process';

/**
 * Attempts to launch default system browser to the target URL.
 * Fails silently with a logged message if headless / no display server.
 * @param {string} url
 * @returns {Promise<boolean>}
 */
export async function openBrowser(url) {
  const platform = process.platform;
  let command;
  let args;

  if (platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (platform === 'win32') {
    command = 'cmd.exe';
    args = ['/c', 'start', '""', url];
  } else {
    // Linux, BSD, etc.
    command = 'xdg-open';
    args = [url];
  }

  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: 'ignore', detached: true });
      child.on('error', () => {
        console.log(`ℹ️  Could not open browser automatically. Access at: ${url}`);
        resolve(false);
      });
      child.unref();
      resolve(true);
    } catch {
      console.log(`ℹ️  Could not open browser automatically. Access at: ${url}`);
      resolve(false);
    }
  });
}
