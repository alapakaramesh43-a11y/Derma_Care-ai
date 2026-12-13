import { spawn } from 'node:child_process';

const COMMANDS = [
  { name: 'dev:server', command: 'npm run dev:server' },
  { name: 'dev:client', command: 'npm run dev:client' },
];

const children = new Map();
let shuttingDown = false;
let finalExitCode = 0;

function terminateChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  if (process.platform === 'win32' && child.pid) {
    try {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
        stdio: 'ignore',
      });
      killer.on('error', () => {
        try {
          child.kill('SIGTERM');
        } catch {
          // Ignore if child already exited.
        }
      });
      return;
    } catch {
      // Fall through to child.kill('SIGTERM').
    }
  }

  if (process.platform !== 'win32' && child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM');
      return;
    } catch {
      // Fall through to child.kill('SIGTERM').
    }
  }

  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore if child already exited.
  }
}

function maybeExit() {
  if (shuttingDown && children.size === 0) {
    process.exit(finalExitCode);
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  finalExitCode = exitCode;

  for (const child of children.values()) {
    terminateChild(child);
  }

  maybeExit();
  setTimeout(() => {
    process.exit(finalExitCode);
  }, 1500).unref();
}

for (const { name, command } of COMMANDS) {
  const child = spawn(command, {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: true,
    detached: process.platform !== 'win32',
    env: process.env,
  });

  children.set(name, child);

  child.on('error', (err) => {
    console.error(`[dev] Failed to start ${name}:`, err);
    children.delete(name);
    if (!shuttingDown) {
      shutdown(1);
    } else {
      maybeExit();
    }
  });

  child.on('exit', (code, signal) => {
    children.delete(name);
    if (!shuttingDown) {
      const derivedCode = typeof code === 'number' ? code : signal ? 1 : 0;
      console.error(`[dev] Process "${name}" exited (${signal ?? code}). Stopping remaining processes.`);
      shutdown(derivedCode);
    } else {
      maybeExit();
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
