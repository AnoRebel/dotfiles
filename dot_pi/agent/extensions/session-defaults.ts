// Agreed opt-in baseline. These are configuration flags, not routing/session IDs.
// Set before session_start; pi-memory reads these knobs dynamically.
export default function sessionDefaults(): void {
  process.env.PI_MEMORY_SNAPSHOT = 'stable';
  process.env.PI_MEMORY_EXIT_SUMMARY = '0';
  process.env.PI_MEMORY_QMD_UPDATE = 'manual';
  process.env.ACP_AUTO_UPDATE = '0';
  process.env.BILI_ADVISORY_CHECK = '0';
  process.env.ACP_AUTO_RESTART_ON_UPDATE = '0';
}
