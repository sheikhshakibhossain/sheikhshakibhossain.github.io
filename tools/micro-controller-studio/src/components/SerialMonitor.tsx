import { useEffect, useRef, useState } from 'react';
import { Plug, PlugZap, Send, Trash2 } from 'lucide-react';

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

const BAUD_RATES = [9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600];

const LINE_ENDINGS: Record<string, { label: string; value: string }> = {
  lf: { label: 'Newline (\\n)', value: '\n' },
  crlf: { label: 'Both NL & CR (\\r\\n)', value: '\r\n' },
  cr: { label: 'Carriage Return (\\r)', value: '\r' },
  none: { label: 'No line ending', value: '' },
};

export function SerialMonitor() {
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [lineEnding, setLineEnding] = useState<string>('lf');
  const [connected, setConnected] = useState<boolean>(false);
  const [output, setOutput] = useState<string>('');
  const [inputText, setInputText] = useState<string>('');
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const outputRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (autoScroll && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output, autoScroll]);

  useEffect(() => {
    return () => {
      void disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async () => {
    setError(null);
    const nav = navigator as Navigator & {
      serial?: { requestPort: () => Promise<SerialPortLike> };
    };

    if (!nav.serial) {
      setError(
        'Web Serial API is not available in this browser. Use a Chromium-based browser (Chrome, Edge, Brave) over HTTPS or localhost.'
      );
      return;
    }

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      portRef.current = port;
      setConnected(true);
      setOutput((prev) => `${prev}[Connected at ${baudRate} baud]\n`);

      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();

        void (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                const chunk = decoder.decode(value, { stream: true });
                setOutput((prev) => prev + chunk);
              }
            }
          } catch (readErr) {
            if (portRef.current) {
              const msg = readErr instanceof Error ? readErr.message : String(readErr);
              setError(`Serial read error: ${msg}`);
            }
          } finally {
            reader.releaseLock();
            readerRef.current = null;
          }
        })();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setConnected(false);
    }
  };

  const disconnect = async () => {
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current = null;
      }
      if (portRef.current) {
        const port = portRef.current;
        portRef.current = null;
        await port.close();
        setOutput((prev) => `${prev}\n[Disconnected]\n`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Disconnect error: ${msg}`);
    } finally {
      setConnected(false);
    }
  };

  const sendData = async () => {
    if (!connected || !portRef.current?.writable) return;
    setError(null);

    try {
      const writer = portRef.current.writable.getWriter();
      const suffix = LINE_ENDINGS[lineEnding]?.value ?? '\n';
      const payload = new TextEncoder().encode(inputText + suffix);
      await writer.write(payload);
      writer.releaseLock();
      setInputText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Send error: ${msg}`);
    }
  };

  return (
    <section className="panel">
      <h2 className="step-title" style={{ marginBottom: '0.35rem' }}>
        Serial Monitor
      </h2>
      <p className="card-desc" style={{ marginBottom: '1rem' }}>
        Connect to a microcontroller serial port, inspect incoming messages, and send text commands.
      </p>

      <div className="form-grid" style={{ alignItems: 'end' }}>
        <div className="field">
          <label htmlFor="serial-baud">Baud Rate</label>
          <select
            id="serial-baud"
            value={baudRate}
            disabled={connected}
            onChange={(e) => setBaudRate(Number(e.target.value))}
          >
            {BAUD_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate} baud
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="serial-line-ending">Line Ending</label>
          <select
            id="serial-line-ending"
            value={lineEnding}
            onChange={(e) => setLineEnding(e.target.value)}
          >
            {Object.entries(LINE_ENDINGS).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {!connected ? (
            <button type="button" className="btn btn-primary" onClick={connect}>
              <Plug size={16} />
              Connect Port
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={disconnect}>
              <PlugZap size={16} />
              Disconnect
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setOutput('')}
            title="Clear output"
          >
            <Trash2 size={15} />
            Clear
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <span className="badge">{connected ? `Connected (${baudRate} baud)` : 'Disconnected'}</span>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8125rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
          />
          Auto-scroll
        </label>
      </div>

      <pre
        ref={outputRef}
        className="log-box"
        style={{ minHeight: '260px', maxHeight: '380px', marginBottom: '0.85rem' }}
      >
        {output || 'No serial data received yet.'}
      </pre>

      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <input
          type="text"
          className="mono"
          placeholder={connected ? 'Type message to send...' : 'Connect to a serial port first...'}
          value={inputText}
          disabled={!connected}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void sendData();
            }
          }}
          style={{
            flex: 1,
            padding: '0.55rem 0.75rem',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--input)',
            backgroundColor: 'var(--background)',
            color: 'var(--foreground)',
            fontSize: '0.875rem',
          }}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={!connected}
          onClick={() => void sendData()}
        >
          <Send size={15} />
          Send
        </button>
      </div>
    </section>
  );
}
