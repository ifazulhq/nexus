export type MalwareScanStatus = "NOT_CONFIGURED" | "CLEAN" | "INFECTED";

export interface MalwareScanResult {
  status: MalwareScanStatus;
  note: string;
}

/**
 * Pluggable malware-scan hook interface.
 * Honestly reports NOT_CONFIGURED when no antivirus engine is wired; never fakes a CLEAN verdict.
 */
export async function scanBufferForMalware(
  _buffer: Buffer,
  _mimeType: string,
): Promise<MalwareScanResult> {
  return {
    status: "NOT_CONFIGURED",
    note: "No antivirus scanner configured on this environment.",
  };
}
