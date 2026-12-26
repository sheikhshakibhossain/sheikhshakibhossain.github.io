export type FirmwareFormat = 'bin' | 'hex';

export interface FirmwarePart {
  file: string;
  offset?: string;
  url: string;
}

export interface FirmwareMetadata {
  name: string;
  description: string;
  version: string;
  family: string;
  board: string;
  format: FirmwareFormat;
  chipFamily: string;
  flashMode?: string;
  flashSize?: string;
  boardModel?: string;
  bootloader?: string;
  baudRate?: number;
  parts: Array<{
    file: string;
    offset?: string;
  }>;
  author: string;
  documentation?: string;
}

export interface DiscoveredFirmware {
  id: string;
  projectSlug: string;
  family: string;
  board: string;
  name: string;
  description: string;
  version: string;
  format: FirmwareFormat;
  chipFamily: string;
  flashMode?: string;
  flashSize?: string;
  boardModel?: string;
  bootloader?: string;
  baudRate?: number;
  parts: FirmwarePart[];
  author: string;
  documentation?: string;
}

export interface BoardInfo {
  id: string;
  label: string;
  family: string;
  supported: boolean;
  flashingEngine: 'esptool-webserial' | 'stk500-webserial' | 'halfkay-webhid' | 'unsupported';
  firmware: DiscoveredFirmware[];
}

export interface FamilyInfo {
  id: string;
  label: string;
  boards: BoardInfo[];
}

export interface ValidationWarning {
  projectPath: string;
  reason: string;
}

export interface FirmwareCatalogue {
  families: FamilyInfo[];
  allFirmware: DiscoveredFirmware[];
  warnings: ValidationWarning[];
}
