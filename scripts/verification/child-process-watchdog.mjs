/**
 * Wait for a child process with bounded termination and stdio cleanup.
 *
 * A detached descendant can inherit the child's stdout/stderr descriptors.
 * In that case the direct child may exit while the ChildProcess 'close' event
 * remains blocked until those streams close. The final watchdog therefore
 * destroys the parent-side streams before settling the promise.
 */
export function waitForChildWithWatchdog(child, {
  timeoutMs,
  terminationGraceMs = 1500,
  closeWatchdogMs = 5000,
  platform = process.platform,
  onTimeout = () => {},
}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new TypeError('timeoutMs must be a positive integer');
  }
  if (!Number.isInteger(terminationGraceMs) || terminationGraceMs < 0 ||
      !Number.isInteger(closeWatchdogMs) || closeWatchdogMs < 0) {
    throw new TypeError('watchdog delays must be non-negative integers');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let escalation = null;
    let closeWatchdog = null;
    let timeoutCallbackError = null;

    const finish = (value, error = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (escalation !== null) clearTimeout(escalation);
      if (closeWatchdog !== null) clearTimeout(closeWatchdog);
      if (error) reject(error);
      else if (timeoutCallbackError) reject(timeoutCallbackError);
      else resolve(value);
    };

    const signalTree = (signal) => {
      if (!child.pid) return;
      try {
        if (platform === 'win32') child.kill(signal);
        else process.kill(-child.pid, signal);
      } catch {
        try { child.kill(signal); } catch {}
      }
    };

    const timeout = setTimeout(() => {
      try { onTimeout(); } catch (error) {
        // Preserve the diagnostic failure, but never skip child cleanup.
        timeoutCallbackError = error;
      }
      signalTree('SIGTERM');
      escalation = setTimeout(() => {
        signalTree('SIGKILL');
        closeWatchdog = setTimeout(() => {
          if (settled) return;
          // Do not let inherited descendant pipe handles keep this runner alive.
          child.stdout?.destroy();
          child.stderr?.destroy();
          finish(null);
        }, closeWatchdogMs);
      }, terminationGraceMs);
    }, timeoutMs);

    child.once('error', error => finish(null, error));
    child.once('close', exitCode => finish(exitCode));
  });
}
