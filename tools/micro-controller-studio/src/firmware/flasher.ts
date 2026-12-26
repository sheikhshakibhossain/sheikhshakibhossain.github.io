import { ESPLoader, Transport } from 'esptool-js';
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
  const { engine, family, board, chipFamily, flashMode, flashSize, baudRate, parts, onLog, onProgress } = options;

  if (engine === 'unsupported') {
    throw new Error(`Board "${board}" in family "${family}" does not have a supported flashing engine.`);
  }

  const nav = navigator as Navigator & {
    serial?: { requestPort: () => Promise<unknown> };
  };

  if (engine === 'esptool-webserial') {
    if (!nav.serial) {
      throw new Error(
        'Web Serial API is not available in this browser. Use a Chromium-based browser (Chrome, Edge, Brave) over HTTPS or localhost.'
      );
    }

    onLog(`Initializing esptool-js for ${chipFamily} (${family}/${board})...`);
    onProgress(5);

    const port = await nav.serial.requestPort();
    const targetBaud = baudRate ?? 460800;
    const transport = new Transport(port as never, true);

    const terminal = {
      clean: () => {},
      writeLine: (data: string) => onLog(data),
      write: (data: string) => {
        const trimmed = data.trim();
        if (trimmed) onLog(trimmed);
      },
    };

    const esploader = new ESPLoader({
      transport,
      baudrate: targetBaud,
      romBaudrate: 115200,
      terminal,
    });

    try {
      onLog('Connecting to ESP32 bootloader (hold BOOT if needed)...');
      const chip = await esploader.main();
      onLog(`Connected to ${chip}`);
      onProgress(15);

      const fileArray = parts.map((part) => {
        const address = part.offset ? parseInt(part.offset, 16) : 0x10000;
        if (Number.isNaN(address)) {
          throw new Error(`Invalid flash offset "${part.offset}" for "${part.name}".`);
        }
        return {
          data: part.data,
          address,
        };
      });

      onLog(`Writing ${fileArray.length} part(s) to flash...`);
      await esploader.writeFlash({
        fileArray,
        flashSize: (flashSize ?? 'keep') as never,
        flashMode: (flashMode ?? 'keep') as never,
        flashFreq: 'keep',
        eraseAll: false,
        compress: true,
        reportProgress: (_fileIndex: number, written: number, total: number) => {
          const pct = total > 0 ? 15 + Math.round((written / total) * 80) : 15;
          onProgress(Math.min(95, pct));
        },
      });

      onLog('Resetting device...');
      await esploader.after();
      onProgress(100);
      onLog('Flash complete!');
    } finally {
      await transport.disconnect();
      onLog('Serial port disconnected.');
    }
    return;
  }

  throw new Error(
    `Flashing engine "${engine}" for ${family}/${board} is not yet implemented in this browser build.`
  );
}
