import type {
  BoardInfo,
  DiscoveredFirmware,
  FamilyInfo,
  FirmwareCatalogue,
  FirmwareFormat,
  FirmwareMetadata,
  FirmwarePart,
  ValidationWarning,
} from './types';

// Build-time discovery via Vite's import.meta.glob
const rawMetadataModules = import.meta.glob('../../firmware/**/metadata.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const binaryAssetModules = import.meta.glob('../../firmware/**/*.{bin,hex}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const FAMILY_LABELS: Record<string, string> = {
  esp32: 'ESP32',
  arduino: 'Arduino',
  teensy: 'Teensy',
};

const BOARD_LABELS: Record<string, string> = {
  'esp32-devkit-v1': 'ESP32 DevKit V1',
  'esp32-s3': 'ESP32-S3',
  'esp32-c3': 'ESP32-C3',
  uno: 'Arduino Uno',
  mega: 'Arduino Mega 2560',
  nano: 'Arduino Nano',
  'teensy-4.0': 'Teensy 4.0',
  'teensy-4.1': 'Teensy 4.1',
};

const SUPPORTED_BOARDS: Record<string, BoardInfo['flashingEngine']> = {
  'esp32/esp32-devkit-v1': 'esptool-webserial',
  'esp32/esp32-s3': 'esptool-webserial',
  'esp32/esp32-c3': 'esptool-webserial',
  'arduino/uno': 'stk500-webserial',
  'arduino/mega': 'stk500-webserial',
  'arduino/nano': 'stk500-webserial',
  'teensy/teensy-4.0': 'halfkay-webhid',
  'teensy/teensy-4.1': 'halfkay-webhid',
};

function formatLabel(slug: string, map: Record<string, string>): string {
  if (map[slug]) return map[slug];
  return slug
    .split(/[-_]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function isValidHexOffset(offset: string | undefined): boolean {
  if (!offset) return false;
  return /^0x[0-9a-fA-F]+$/.test(offset.trim());
}

/**
 * Parses a glob path like `../../firmware/esp32/esp32-devkit-v1/wifi-scanner/metadata.json`
 * into { family, board, projectSlug, projectPath }.
 */
function parseProjectPath(globPath: string) {
  const normalized = globPath.replace(/^.*\/firmware\//, '');
  const segments = normalized.split('/');
  if (segments.length < 4) return null;
  const [family, board, projectSlug] = segments;
  return {
    family,
    board,
    projectSlug,
    projectPath: `${family}/${board}/${projectSlug}`,
    fileName: segments.slice(3).join('/'),
  };
}

export function buildFirmwareCatalogue(): FirmwareCatalogue {
  const warnings: ValidationWarning[] = [];
  const allFirmware: DiscoveredFirmware[] = [];
  const seenIds = new Set<string>();
  const seenNamesPerBoard = new Set<string>();

  // Index binary assets by projectPath -> fileName -> url
  const assetsByProject = new Map<string, Map<string, string>>();
  for (const [globPath, url] of Object.entries(binaryAssetModules)) {
    const parsed = parseProjectPath(globPath);
    if (!parsed) continue;
    if (!assetsByProject.has(parsed.projectPath)) {
      assetsByProject.set(parsed.projectPath, new Map());
    }
    assetsByProject.get(parsed.projectPath)!.set(parsed.fileName, url);
  }

  // Check for binary projects missing metadata.json
  const metadataProjectPaths = new Set<string>();
  for (const globPath of Object.keys(rawMetadataModules)) {
    const parsed = parseProjectPath(globPath);
    if (parsed) metadataProjectPaths.add(parsed.projectPath);
  }

  for (const projectPath of assetsByProject.keys()) {
    if (!metadataProjectPaths.has(projectPath)) {
      const msg = 'Missing metadata.json in firmware project directory.';
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
    }
  }

  // Parse and validate each metadata.json
  for (const [globPath, rawJson] of Object.entries(rawMetadataModules)) {
    const parsed = parseProjectPath(globPath);
    if (!parsed) continue;

    const { family, board, projectSlug, projectPath } = parsed;
    let meta: Partial<FirmwareMetadata>;

    try {
      meta = JSON.parse(rawJson) as Partial<FirmwareMetadata>;
    } catch (err) {
      const msg = `Invalid JSON in metadata.json: ${(err as Error).message}`;
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    // Validate required fields
    const requiredFields: Array<keyof FirmwareMetadata> = [
      'name',
      'description',
      'version',
      'family',
      'board',
      'format',
      'chipFamily',
      'parts',
      'author',
    ];
    const missing = requiredFields.filter((f) => {
      const val = meta[f];
      return val === undefined || val === null || val === '';
    });

    if (missing.length > 0) {
      const msg = `Missing required metadata fields: ${missing.join(', ')}`;
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    // Validate family & board match directory structure
    if (meta.family !== family || meta.board !== board) {
      const msg = `Metadata family/board (${meta.family}/${meta.board}) does not match directory (${family}/${board}).`;
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    // Validate format
    if (meta.format !== 'bin' && meta.format !== 'hex') {
      const msg = `Unsupported firmware format "${meta.format}". Expected "bin" or "hex".`;
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    // Validate parts
    if (!Array.isArray(meta.parts) || meta.parts.length === 0) {
      const msg = 'Metadata "parts" must be a non-empty array.';
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    const projectAssets = assetsByProject.get(projectPath);
    const resolvedParts: FirmwarePart[] = [];
    let partsValid = true;

    for (const part of meta.parts) {
      if (!part.file) {
        partsValid = false;
        warnings.push({ projectPath, reason: 'Part entry missing "file" property.' });
        break;
      }

      const ext = part.file.split('.').pop()?.toLowerCase();
      if (ext !== 'bin' && ext !== 'hex') {
        partsValid = false;
        warnings.push({ projectPath, reason: `Unsupported file extension ".${ext}" for "${part.file}".` });
        break;
      }

      if (ext !== meta.format) {
        partsValid = false;
        warnings.push({
          projectPath,
          reason: `File "${part.file}" extension (.${ext}) does not match metadata format "${meta.format}".`,
        });
        break;
      }

      if (meta.format === 'bin' && !isValidHexOffset(part.offset)) {
        partsValid = false;
        warnings.push({
          projectPath,
          reason: `Invalid or missing hex flash offset "${part.offset ?? ''}" for "${part.file}".`,
        });
        break;
      }

      const url = projectAssets?.get(part.file);
      if (!url) {
        partsValid = false;
        warnings.push({
          projectPath,
          reason: `Missing firmware binary "${part.file}" in project directory.`,
        });
        break;
      }

      resolvedParts.push({
        file: part.file,
        offset: part.offset,
        url,
      });
    }

    if (!partsValid) {
      console.warn(`[Firmware Discovery] ${projectPath}: Excluded due to invalid parts.`);
      continue;
    }

    // Check duplicates
    const id = `${family}/${board}/${projectSlug}`;
    const boardNameKey = `${family}/${board}/${meta.name!.toLowerCase()}`;
    if (seenIds.has(id) || seenNamesPerBoard.has(boardNameKey)) {
      const msg = `Duplicate firmware entry "${meta.name}" for ${family}/${board}.`;
      console.warn(`[Firmware Discovery] ${projectPath}: ${msg}`);
      warnings.push({ projectPath, reason: msg });
      continue;
    }

    seenIds.add(id);
    seenNamesPerBoard.add(boardNameKey);

    allFirmware.push({
      id,
      projectSlug,
      family,
      board,
      name: meta.name!,
      description: meta.description!,
      version: meta.version!,
      format: meta.format as FirmwareFormat,
      chipFamily: meta.chipFamily!,
      flashMode: meta.flashMode,
      flashSize: meta.flashSize,
      boardModel: meta.boardModel,
      bootloader: meta.bootloader,
      baudRate: meta.baudRate,
      parts: resolvedParts,
      author: meta.author!,
      documentation: meta.documentation,
    });
  }

  // Group into FamilyInfo -> BoardInfo -> DiscoveredFirmware[]
  const familyMap = new Map<string, Map<string, DiscoveredFirmware[]>>();

  for (const fw of allFirmware) {
    if (!familyMap.has(fw.family)) {
      familyMap.set(fw.family, new Map());
    }
    const boardMap = familyMap.get(fw.family)!;
    if (!boardMap.has(fw.board)) {
      boardMap.set(fw.board, []);
    }
    boardMap.get(fw.board)!.push(fw);
  }

  const families: FamilyInfo[] = Array.from(familyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([familyId, boardMap]) => {
      const boards: BoardInfo[] = Array.from(boardMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([boardId, firmwareList]) => {
          const engine = SUPPORTED_BOARDS[`${familyId}/${boardId}`] ?? 'unsupported';
          return {
            id: boardId,
            label: formatLabel(boardId, BOARD_LABELS),
            family: familyId,
            supported: engine !== 'unsupported',
            flashingEngine: engine,
            firmware: firmwareList.sort((a, b) => a.name.localeCompare(b.name)),
          };
        });

      return {
        id: familyId,
        label: formatLabel(familyId, FAMILY_LABELS),
        boards,
      };
    });

  return {
    families,
    allFirmware,
    warnings,
  };
}

export const firmwareCatalogue = buildFirmwareCatalogue();
