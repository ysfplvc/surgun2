import type { GameState, LogEntry } from './state';

/** Günlükte en fazla tutulacak kayıt (kayıt dosyası şişmesin). */
export const MAX_LOG_ENTRIES = 300;

export function addLog(
  state: GameState,
  key: string,
  severity: LogEntry['severity'] = 'info',
  params?: LogEntry['params'],
): void {
  const entry: LogEntry = { tick: state.tick, key, severity };
  if (params) entry.params = params;
  state.log.push(entry);
  if (state.log.length > MAX_LOG_ENTRIES) state.log.splice(0, state.log.length - MAX_LOG_ENTRIES);
}
