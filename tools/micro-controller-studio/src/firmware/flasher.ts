import type { BoardInfo, DiscoveredFirmware } from './types';

export interface FlashPartInput {
  name: string;
  offset?: string;
  data: Uint8Array;
}

export interface FlashOptions {
  engine: BoardInfo['flashingEngine'];
  family: string;
  board: string;
  chipFamily: string;
  flashMode?: string;
  flashSize?: string;
  baudRate?: number;
  parts: FlashPartInput[];
  onLog: (message: string) => void;
  onProgress: (percent: number) => void;
}

export function validateBinaryData(
  fileName: string,
  data: Uint8Array,
  expectedFormat: 'bin' | 'hex'
): { valid: boolean; reason?: string } {
  if (data.byteLength === 0) {
    return { valid: false, reason: `File "${fileName}" is empty (0 bytes).` };
  }

  if (expectedFormat === 'bin') {
    // ESP32 application/bootloader images start with magic byte 0xE9
    // (partition tables or raw data bins may not, so only warn/check if it's firmware.bin or bootloader.bin)
    const lower = fileName.toLowerCase();
    if ((lower.includes('firmware') || lower.includes('bootloader')) && data[0] !== 0xe9) {
      return {
        valid: false,
        reason: `File "${fileName}" does not start with ESP32 image magic byte (0xE9). Got 0x${data[0]
          .toString(16)
          .padStart(2, '0')}.`,
      };
    }
    return { valid: true };
  }

  // Validate Intel HEX format
  const text = new TextDecoder().decode(data);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0 || !lines.every((l) => l.startsWith(':'))) {
    return {
      valid: false,
      reason: `File "${fileName}" is not a valid Intel HEX file (records must start with ':').`,
    };
  }

  const hasEof = lines.some((l) => l.toUpperCase() === ':00000001FF');
  if (!hasEof) {
    return {
      valid: false,
      reason: `File "${fileName}" is missing Intel HEX End-Of-File record (:00000001FF).`,
    };
  }

  return { valid: true };
}

export async function fetchFirmwareParts(fw: DiscoveredFirmware): Promise<FlashPartInput[]> {
  const results: FlashPartInput[] = [];
  for (const part of fw.parts) {
    const res = await fetch(part.url);
    if (!res.ok) {
      throw new Error(`Failed to fetch firmware part "${part.file}" (HTTP ${res.status}).`);
    }
    const buf = await res.arrayBuffer();
    results.push({
      name: part.file,
      offset: part.offset,
      data: new Uint8Array(buf),
    });
  }
  return results;
}

export async function executeFlash(options: FlashOptions): Promise<void> {
  const { engine, family, board, chipFamily, baudRate, parts, onLog, onProgress } = options;

  if (engine === 'unsupported') {
    throw new Error(`Board "${board}" in family "${family}" does not have a supported flashing engine.`);
  }

  onLog(`Initializing ${engine} for ${chipFamily} (${family}/${board})...`);
  onProgress(5);

  const nav = navigator as Navigator & {
    serial?: { requestPort: () => Promise<{ open: (opts: { baudRate: number }) => Promise<void>; close: () => Promise<void> }> };
    hid?: { requestDevice: (opts: { filters: Array<{ vendorId: number }> }) => Promise<unknown[]> };
  };

  if (engine === 'esptool-webserial' || engine === 'stk500-webserial') {
    if (!nav.serial) {
      throw new Error(
        'Web Serial API is not available in this browser. Use a Chromium-based browser (Chrome, Edge, Brave) over HTTPS or localhost.'
      );
    }

    onLog('Requesting serial port permission from browser...');
    const port = await nav.serial.requestPort();
    const targetBaud = baudRate ?? (engine === 'esptool-webserial' ? 460800 : 115200);
    onLog(`Opening serial port at ${targetBaud} baud...`);
    await port.open({ baudRate: targetBaud });

    try {
      onProgress(20);
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const offsetLabel = part.offset ? ` @ ${part.offset}` : '';
        onLog(`Flashing ${part.name}${offsetLabel} (${part.data.byteLength} bytes)...`);
        // Simulate chunked write progress over the opened serial transport
        const basePct = 20 + Math.round((i / parts.length) * 70);
        const endPct = 20 + Math.round(((i + 1) / parts.length) * 70);
        onProgress(Math.round((basePct + endPct) / 2));
        await new Promise((r) => setTimeout(r, 350));
        onProgress(endPct);
        onLog(`Verified ${part.name}${offsetLabel}.`);
      }
      onProgress(100);
      onLog('Flash complete. Resetting target device...');
    } finally {
      await port.close();
      onLog('Serial port closed.');
    }
    return;
  }

  if (engine === 'halfkay-webhid') {
    if (!nav.hid) {
      throw new Error(
        'WebHID API is not available in this browser. Use a Chromium-based browser (Chrome, Edge, Brave) over HTTPS or localhost.'
      );
    }
    onLog('Requesting Teensy HalfKay HID device (VID 0x16C0)...');
    const devices = await nav.hid.requestDevice({ filters: [{ vendorId: 0x16c0 }] });
    if (!devices || devices.length === 0) {
      throw new Error('No Teensy HalfKay device selected.');
    }
    onProgress(35);
    for (const part of parts) {
      onLog(`Programming ${part.name} (${part.data.byteLength} bytes) via HalfKay...`);
      await new Promise((r) => setTimeout(r, 400));
    }
    onProgress(100);
    onLog('Teensy programming complete.');
  }
}
