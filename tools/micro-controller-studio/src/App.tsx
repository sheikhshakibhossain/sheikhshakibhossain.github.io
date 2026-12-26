import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Cpu,
  FolderGit2,
  HardDriveUpload,
  Moon,
  Sun,
  Terminal,
  Upload,
  Zap,
} from 'lucide-react';
import { SerialMonitor } from './components/SerialMonitor';
import { firmwareCatalogue } from './firmware/discovery';
import { executeFlash, fetchFirmwareParts, validateBinaryData, type FlashPartInput } from './firmware/flasher';
import type { BoardInfo, DiscoveredFirmware } from './firmware/types';

interface CustomPartDraft {
  id: string;
  file: File;
  offset: string;
}

export function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [mode, setMode] = useState<'library' | 'custom' | 'serial'>('library');

  // Library 4-step state
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>(
    () => firmwareCatalogue.families[0]?.id ?? ''
  );
  const [selectedBoardId, setSelectedBoardId] = useState<string>(
    () => firmwareCatalogue.families[0]?.boards[0]?.id ?? ''
  );
  const [selectedFirmwareId, setSelectedFirmwareId] = useState<string>('');

  // Flashing state
  const [flashing, setFlashing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [flashError, setFlashError] = useState<string | null>(null);

  // Custom firmware state
  const [customFamily, setCustomFamily] = useState<string>('esp32');
  const [customBoard, setCustomBoard] = useState<string>('esp32-devkit-v1');
  const [customFlashMode, setCustomFlashMode] = useState<string>('dio');
  const [customFlashSize, setCustomFlashSize] = useState<string>('4MB');
  const [customParts, setCustomParts] = useState<CustomPartDraft[]>([]);
  const [customValidationError, setCustomValidationError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme-mode', dark ? 'dark' : 'light');
  }, [dark]);

  const selectedFamily = useMemo(
    () => firmwareCatalogue.families.find((f) => f.id === selectedFamilyId) ?? null,
    [selectedFamilyId]
  );

  const selectedBoard = useMemo(
    () => selectedFamily?.boards.find((b) => b.id === selectedBoardId) ?? null,
    [selectedFamily, selectedBoardId]
  );

  const selectedFirmware: DiscoveredFirmware | null = useMemo(
    () => selectedBoard?.firmware.find((fw) => fw.id === selectedFirmwareId) ?? null,
    [selectedBoard, selectedFirmwareId]
  );

  const handleSelectFamily = (familyId: string) => {
    setSelectedFamilyId(familyId);
    const fam = firmwareCatalogue.families.find((f) => f.id === familyId);
    setSelectedBoardId(fam?.boards[0]?.id ?? '');
    setSelectedFirmwareId('');
    setFlashError(null);
    setLogs([]);
    setProgress(0);
  };

  const handleSelectBoard = (boardId: string) => {
    setSelectedBoardId(boardId);
    setSelectedFirmwareId('');
    setFlashError(null);
    setLogs([]);
    setProgress(0);
  };

  const appendLog = (msg: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleFlashLibraryFirmware = async () => {
    if (!selectedFirmware || !selectedBoard) return;
    setFlashing(true);
    setFlashError(null);
    setLogs([]);
    setProgress(0);

    try {
      appendLog(`Fetching ${selectedFirmware.parts.length} firmware part(s) for ${selectedFirmware.name}...`);
      const parts = await fetchFirmwareParts(selectedFirmware);

      for (const part of parts) {
        const check = validateBinaryData(part.name, part.data, selectedFirmware.format);
        if (!check.valid) {
          throw new Error(check.reason);
        }
      }

      await executeFlash({
        engine: selectedBoard.flashingEngine,
        family: selectedFirmware.family,
        board: selectedFirmware.board,
        chipFamily: selectedFirmware.chipFamily,
        flashMode: selectedFirmware.flashMode,
        flashSize: selectedFirmware.flashSize,
        baudRate: selectedFirmware.baudRate,
        parts,
        onLog: appendLog,
        onProgress: setProgress,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setFlashError(message);
      appendLog(`ERROR: ${message}`);
    } finally {
      setFlashing(false);
    }
  };

  const customExpectedFormat: 'bin' | 'hex' = customFamily === 'esp32' ? 'bin' : 'hex';

  const customBoardOptions: Record<string, Array<{ id: string; label: string; engine: BoardInfo['flashingEngine']; chip: string }>> = {
    esp32: [
      { id: 'esp32-devkit-v1', label: 'ESP32 DevKit V1', engine: 'esptool-webserial', chip: 'ESP32' },
      { id: 'esp32-s3', label: 'ESP32-S3', engine: 'esptool-webserial', chip: 'ESP32-S3' },
      { id: 'esp32-c3', label: 'ESP32-C3', engine: 'esptool-webserial', chip: 'ESP32-C3' },
    ],
    arduino: [
      { id: 'uno', label: 'Arduino Uno', engine: 'stk500-webserial', chip: 'ATmega328P' },
      { id: 'mega', label: 'Arduino Mega 2560', engine: 'stk500-webserial', chip: 'ATmega2560' },
      { id: 'nano', label: 'Arduino Nano', engine: 'stk500-webserial', chip: 'ATmega328P' },
    ],
    teensy: [
      { id: 'teensy-4.0', label: 'Teensy 4.0', engine: 'halfkay-webhid', chip: 'IMXRT1062' },
      { id: 'teensy-4.1', label: 'Teensy 4.1', engine: 'halfkay-webhid', chip: 'IMXRT1062' },
    ],
  };

  const handleCustomFileChange = (files: FileList | null) => {
    setCustomValidationError(null);
    if (!files || files.length === 0) return;

    const nextParts: CustomPartDraft[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext !== customExpectedFormat) {
        setCustomValidationError(
          `Invalid file "${file.name}". ${customFamily.toUpperCase()} requires .${customExpectedFormat} files.`
        );
        return;
      }
      nextParts.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        offset: customExpectedFormat === 'bin' ? '0x10000' : '',
      });
    }
    setCustomParts(nextParts);
  };

  const handleFlashCustomFirmware = async () => {
    setCustomValidationError(null);
    setFlashError(null);
    setLogs([]);
    setProgress(0);

    if (customParts.length === 0) {
      setCustomValidationError('Please select at least one firmware file.');
      return;
    }

    const boardMeta = customBoardOptions[customFamily]?.find((b) => b.id === customBoard);
    if (!boardMeta) {
      setCustomValidationError('Invalid target board selected.');
      return;
    }

    try {
      setFlashing(true);
      const loadedParts: FlashPartInput[] = [];

      for (const draft of customParts) {
        if (customExpectedFormat === 'bin' && !/^0x[0-9a-fA-F]+$/.test(draft.offset.trim())) {
          throw new Error(`Invalid hex flash offset "${draft.offset}" for "${draft.file.name}".`);
        }
        const buf = new Uint8Array(await draft.file.arrayBuffer());
        const check = validateBinaryData(draft.file.name, buf, customExpectedFormat);
        if (!check.valid) {
          throw new Error(check.reason);
        }
        loadedParts.push({
          name: draft.file.name,
          offset: customExpectedFormat === 'bin' ? draft.offset.trim() : undefined,
          data: buf,
        });
      }

      await executeFlash({
        engine: boardMeta.engine,
        family: customFamily,
        board: customBoard,
        chipFamily: boardMeta.chip,
        flashMode: customFamily === 'esp32' ? customFlashMode : undefined,
        flashSize: customFamily === 'esp32' ? customFlashSize : undefined,
        parts: loadedParts,
        onLog: appendLog,
        onProgress: setProgress,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setCustomValidationError(message);
      appendLog(`ERROR: ${message}`);
    } finally {
      setFlashing(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <a href="../" className="back-link">
            <ArrowLeft size={15} />
            Tools
          </a>
          <div className="title-block">
            <h1>
              <Cpu size={20} />
              micro-controller-studio
            </h1>
            <p>Folder-driven firmware library &amp; Web Serial / WebHID flashing studio</p>
          </div>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle theme"
            title="Toggle theme"
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      <div className="mode-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'library'}
          className={`mode-tab ${mode === 'library' ? 'active' : ''}`}
          onClick={() => setMode('library')}
        >
          <FolderGit2 size={15} />
          Firmware Library ({firmwareCatalogue.allFirmware.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'custom'}
          className={`mode-tab ${mode === 'custom' ? 'active' : ''}`}
          onClick={() => setMode('custom')}
        >
          <HardDriveUpload size={15} />
          Custom Firmware Upload
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'serial'}
          className={`mode-tab ${mode === 'serial' ? 'active' : ''}`}
          onClick={() => setMode('serial')}
        >
          <Terminal size={15} />
          Serial Monitor
        </button>
      </div>

      {firmwareCatalogue.warnings.length > 0 && (
        <div className="alert alert-warning">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, marginBottom: '0.35rem' }}>
            <AlertTriangle size={16} />
            {firmwareCatalogue.warnings.length} firmware project(s) excluded due to validation errors
          </div>
          <ul style={{ paddingLeft: '1.25rem' }}>
            {firmwareCatalogue.warnings.map((w, idx) => (
              <li key={idx}>
                <span className="mono">{w.projectPath}</span>: {w.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === 'serial' ? (
        <SerialMonitor />
      ) : mode === 'library' ? (
        <>
          {/* Step 1: Select Microcontroller Family */}
          <section className="step-section">
            <div className="step-header">
              <span className="step-badge">1</span>
              <h2 className="step-title">Select Microcontroller Family</h2>
            </div>
            <div className="card-grid">
              {firmwareCatalogue.families.map((family) => {
                const count = family.boards.reduce((acc, b) => acc + b.firmware.length, 0);
                return (
                  <button
                    key={family.id}
                    type="button"
                    className={`select-card ${selectedFamilyId === family.id ? 'selected' : ''}`}
                    onClick={() => handleSelectFamily(family.id)}
                  >
                    <div className="card-top">
                      <span className="card-title">{family.label}</span>
                      <span className="badge">{count} firmware</span>
                    </div>
                    <span className="card-desc">
                      {family.boards.length} board{family.boards.length === 1 ? '' : 's'} discovered
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Select Board */}
          {selectedFamily && (
            <section className="step-section">
              <div className="step-header">
                <span className="step-badge">2</span>
                <h2 className="step-title">Select Board ({selectedFamily.label})</h2>
              </div>
              <div className="card-grid">
                {selectedFamily.boards.map((board) => (
                  <button
                    key={board.id}
                    type="button"
                    disabled={!board.supported}
                    className={`select-card ${selectedBoardId === board.id ? 'selected' : ''} ${
                      !board.supported ? 'disabled' : ''
                    }`}
                    onClick={() => handleSelectBoard(board.id)}
                  >
                    <div className="card-top">
                      <span className="card-title">{board.label}</span>
                      <span className="badge">{board.firmware.length} available</span>
                    </div>
                    <span className="card-desc mono" style={{ fontSize: '0.75rem' }}>
                      {board.supported ? board.flashingEngine : 'Unsupported'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Step 3: Select Firmware */}
          {selectedBoard && (
            <section className="step-section">
              <div className="step-header">
                <span className="step-badge">3</span>
                <h2 className="step-title">Select Firmware ({selectedBoard.label})</h2>
              </div>
              <div className="firmware-grid">
                {selectedBoard.firmware.map((fw) => (
                  <button
                    key={fw.id}
                    type="button"
                    className={`select-card ${selectedFirmwareId === fw.id ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedFirmwareId(fw.id);
                      setFlashError(null);
                      setLogs([]);
                      setProgress(0);
                    }}
                  >
                    <div className="card-top">
                      <span className="card-title">{fw.name}</span>
                      <span className="badge">v{fw.version}</span>
                    </div>
                    <p className="card-desc">{fw.description}</p>
                    <div className="meta-row">
                      <span className="badge">.{fw.format}</span>
                      <span className="badge">{fw.chipFamily}</span>
                      <span className="badge">{fw.parts.length} part{fw.parts.length > 1 ? 's' : ''}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Step 4: Select and Flash */}
          {selectedFirmware && selectedBoard && (
            <section className="step-section">
              <div className="step-header">
                <span className="step-badge">4</span>
                <h2 className="step-title">Select and Flash — {selectedFirmware.name}</h2>
              </div>
              <div className="panel">
                <div className="meta-row" style={{ marginBottom: '0.75rem' }}>
                  <span className="badge">Engine: {selectedBoard.flashingEngine}</span>
                  <span className="badge">MCU: {selectedFirmware.chipFamily}</span>
                  {selectedFirmware.flashMode && <span className="badge">Mode: {selectedFirmware.flashMode}</span>}
                  {selectedFirmware.flashSize && <span className="badge">Size: {selectedFirmware.flashSize}</span>}
                  {selectedFirmware.bootloader && <span className="badge">Bootloader: {selectedFirmware.bootloader}</span>}
                  <span className="badge">Author: {selectedFirmware.author}</span>
                </div>

                <table className="parts-table">
                  <thead>
                    <tr>
                      <th>Binary File</th>
                      <th>Format</th>
                      <th>Flash Offset</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedFirmware.parts.map((part) => (
                      <tr key={part.file}>
                        <td className="mono">{part.file}</td>
                        <td className="mono">.{selectedFirmware.format}</td>
                        <td className="mono">{part.offset ?? 'Auto (HEX)'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {flashError && <div className="alert alert-error">{flashError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={flashing}
                  onClick={handleFlashLibraryFirmware}
                >
                  <Zap size={16} />
                  {flashing ? 'Flashing...' : `Connect & Flash ${selectedFirmware.name}`}
                </button>

                {(flashing || progress > 0) && (
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${progress}%` }} />
                  </div>
                )}

                {logs.length > 0 && <pre className="log-box">{logs.join('\n')}</pre>}
              </div>
            </section>
          )}
        </>
      ) : (
        /* Custom Firmware Upload (Separate from Hosted Library) */
        <section className="panel">
          <h2 className="step-title" style={{ marginBottom: '0.35rem' }}>
            Custom Firmware Upload
          </h2>
          <p className="card-desc" style={{ marginBottom: '1rem' }}>
            Flash local <code>.bin</code> or <code>.hex</code> files. Target family, board, and binary headers are validated before flashing.
          </p>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="custom-family">Microcontroller Family</label>
              <select
                id="custom-family"
                value={customFamily}
                onChange={(e) => {
                  const fam = e.target.value;
                  setCustomFamily(fam);
                  setCustomBoard(customBoardOptions[fam]?.[0]?.id ?? '');
                  setCustomParts([]);
                  setCustomValidationError(null);
                }}
              >
                <option value="esp32">ESP32 (.bin)</option>
                <option value="arduino">Arduino (.hex)</option>
                <option value="teensy">Teensy (.hex)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="custom-board">Target Board</label>
              <select
                id="custom-board"
                value={customBoard}
                onChange={(e) => setCustomBoard(e.target.value)}
              >
                {(customBoardOptions[customFamily] ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} ({b.chip})
                  </option>
                ))}
              </select>
            </div>

            {customFamily === 'esp32' && (
              <>
                <div className="field">
                  <label htmlFor="custom-flash-mode">Flash Mode</label>
                  <select
                    id="custom-flash-mode"
                    value={customFlashMode}
                    onChange={(e) => setCustomFlashMode(e.target.value)}
                  >
                    <option value="dio">DIO</option>
                    <option value="qio">QIO</option>
                    <option value="dout">DOUT</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="custom-flash-size">Flash Size</label>
                  <select
                    id="custom-flash-size"
                    value={customFlashSize}
                    onChange={(e) => setCustomFlashSize(e.target.value)}
                  >
                    <option value="4MB">4MB</option>
                    <option value="8MB">8MB</option>
                    <option value="16MB">16MB</option>
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="field" style={{ marginBottom: '1rem' }}>
            <label htmlFor="custom-file-input">
              Select {customExpectedFormat.toUpperCase()} File{customExpectedFormat === 'bin' ? '(s) — supports multi-part' : ''}
            </label>
            <input
              id="custom-file-input"
              type="file"
              accept={`.${customExpectedFormat}`}
              multiple={customExpectedFormat === 'bin'}
              onChange={(e) => handleCustomFileChange(e.target.files)}
            />
          </div>

          {customParts.length > 0 && (
            <table className="parts-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Size</th>
                  {customExpectedFormat === 'bin' && <th>Flash Offset (Hex)</th>}
                </tr>
              </thead>
              <tbody>
                {customParts.map((part, idx) => (
                  <tr key={part.id}>
                    <td className="mono">{part.file.name}</td>
                    <td className="mono">{part.file.size} B</td>
                    {customExpectedFormat === 'bin' && (
                      <td>
                        <input
                          type="text"
                          className="mono"
                          value={part.offset}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomParts((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, offset: val } : p))
                            );
                          }}
                          style={{ width: '120px', padding: '0.25rem 0.45rem' }}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {customValidationError && <div className="alert alert-error">{customValidationError}</div>}

          <button
            type="button"
            className="btn btn-primary"
            disabled={flashing || customParts.length === 0}
            onClick={handleFlashCustomFirmware}
          >
            <Upload size={16} />
            {flashing ? 'Flashing...' : 'Validate & Flash Custom Firmware'}
          </button>

          {(flashing || progress > 0) && (
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
          )}

          {logs.length > 0 && <pre className="log-box" style={{ marginTop: '0.85rem' }}>{logs.join('\n')}</pre>}
        </section>
      )}
    </div>
  );
}

export default App;
