interface LogEntry {
  level: string;
  message: string;
  timestamp: string;
  [key: string]: unknown;
}

const log = (level: string, message: string, meta: Record<string, unknown> = {}): void => {
  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...meta,
  };
  console.log(JSON.stringify(entry));
};

const logger = {
  info: (message: string, meta: Record<string, unknown> = {}) => log('info', message, meta),
  warn: (message: string, meta: Record<string, unknown> = {}) => log('warn', message, meta),
  error: (message: string, meta: Record<string, unknown> = {}) => log('error', message, meta),
};

export default logger;
