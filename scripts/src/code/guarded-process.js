import { spawn } from 'node:child_process';

export const MAX_SCAN_MEMORY_MB = 2_048;
export const MEMORY_EXIT = 137;

/**
 * A watcher next to the child. It ends the child when it takes too much memory, and also when
 * this process is gone, killed or not: an orphan would go on alone until the computer is full.
 */
const WATCH = `
limit=$1; parent=$2; shift 2
"$@" &
child=$!
(
  while kill -0 "$child" 2>/dev/null; do
    kill -0 "$parent" 2>/dev/null || { kill -9 "$child" 2>/dev/null; exit; }
    used=$(ps -o rss= -p "$child" 2>/dev/null | tr -d ' ')
    [ "\${used:-0}" -gt "$limit" ] && { kill -9 "$child" 2>/dev/null; exit; }
    sleep 0.3
  done
) >/dev/null 2>&1 &
wait "$child"
`;

export function spawnGuarded(command, parameters, options, limitMb = MAX_SCAN_MEMORY_MB) {
  return spawn('/bin/sh', ['-c', WATCH, 'guard', String(limitMb * 1024), String(process.pid), command, ...parameters], options);
}
