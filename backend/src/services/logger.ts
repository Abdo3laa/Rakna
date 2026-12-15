import path from 'path';
import { promises as fs } from 'fs';
import { createWriteStream } from 'fs';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG' | 'SUCCESS';

interface LogData {
    type: LogLevel;
    text: string;
    error?: Error | unknown;
    context?: Record<string, any>;
    userId?: string;
    requestId?: string;
}

// ANSI color codes for console output
const colors = {
    INFO: '\x1b[36m',      // Cyan
    WARN: '\x1b[33m',      // Yellow
    ERROR: '\x1b[31m',     // Red
    DEBUG: '\x1b[35m',     // Magenta
    SUCCESS: '\x1b[32m',   // Green
    RESET: '\x1b[0m',      // Reset
};

// Get environment - use debug logging only in development
const isDevelopment = process.env.NODE_ENV !== 'production';

const logLevelPriority: Record<LogLevel, number> = {
    ERROR: 4,
    WARN: 3,
    SUCCESS: 2,
    INFO: 1,
    DEBUG: 0,
};

/**
 * Enhanced logger with console output, file writing, and context tracking
 * 
 * Usage Examples:
 * - logger('payment', { type: 'INFO', text: 'Payment created', userId: 'user123', requestId: 'req456' })
 * - logger('auth', { type: 'ERROR', text: 'Auth failed', error: err, context: { provider: 'Firebase' } })
 * - logger('session', { type: 'WARN', text: 'Grace period about to expire', context: { sessionId: 'ses123' } })
 */
export const logger = async (
    filename: string,
    data: LogData
): Promise<void> => {
    try {
        // Skip DEBUG logs in production
        if (data.type === 'DEBUG' && !isDevelopment) {
            return;
        }

        const timestamp = new Date().toISOString();

        // Build the log message with all context
        let fullMessage = `${timestamp} - [${data.type}]`;

        if (data.requestId) {
            fullMessage += ` [RequestID: ${data.requestId}]`;
        }

        if (data.userId) {
            fullMessage += ` [User: ${data.userId}]`;
        }

        fullMessage += ` : ${data.text}`;

        // Add context if provided
        if (data.context && Object.keys(data.context).length > 0) {
            fullMessage += ` | Context: ${JSON.stringify(data.context)}`;
        }

        // Add error details if present
        if (data.error) {
            const err = data.error instanceof Error ? data.error : new Error(String(data.error));
            fullMessage += ` | Error: ${err.message}`;
            if (isDevelopment && err.stack) {
                fullMessage += `\n  Stack: ${err.stack}`;
            }
        }

        fullMessage += '\n';

        // ===== CONSOLE OUTPUT (Always show, but with level filtering in production) =====
        const consoleMessage = `${colors[data.type]}[${data.type}]${colors.RESET} ${data.text}`;

        if (data.type === 'ERROR') {
            console.error(consoleMessage, {
                timestamp,
                ...(data.context && { context: data.context }),
                ...(data.userId && { userId: data.userId }),
                ...(data.requestId && { requestId: data.requestId }),
            });
        } else if (data.type === 'WARN') {
            console.warn(consoleMessage);
        } else if (data.type === 'SUCCESS' || data.type === 'INFO') {
            console.log(consoleMessage);
        } else if (isDevelopment) {
            console.debug(consoleMessage);
        }

        // ===== FILE OUTPUT =====
        const logsDir = path.join(process.cwd(), 'logs');
        const filePath = path.join(logsDir, `${filename}.txt`);

        await fs.mkdir(logsDir, { recursive: true });
        await fs.appendFile(filePath, fullMessage);

        // ===== SEPARATE ERROR LOG =====
        if (data.type === 'ERROR') {
            const errorLogPath = path.join(logsDir, 'errors.txt');
            await fs.appendFile(errorLogPath, fullMessage);
        }

    } catch (error) {
        // Fallback error handling
        console.error('CRITICAL: Failed to write to log file:', error);
        console.error('Original log data:', { filename, data });
    }
};

/**
 * Utility function to create a request ID for tracking
 */
export const generateRequestId = (): string => {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Wrapper for logging payment operations (High Priority)
 */
export const logPayment = async (
    text: string,
    context: Record<string, any>,
    type: LogLevel = 'INFO',
    error?: Error
): Promise<void> => {
    await logger('payment', {
        type,
        text,
        context,
        error,
        userId: context.userId,
        requestId: context.requestId,
    });
};

/**
 * Wrapper for logging session operations (High Priority)
 */
export const logSession = async (
    text: string,
    context: Record<string, any>,
    type: LogLevel = 'INFO',
    error?: Error
): Promise<void> => {
    await logger('session', {
        type,
        text,
        context,
        error,
        userId: context.userId,
        requestId: context.requestId,
    });
};

/**
 * Wrapper for logging reservation operations (High Priority)
 */
export const logReservation = async (
    text: string,
    context: Record<string, any>,
    type: LogLevel = 'INFO',
    error?: Error
): Promise<void> => {
    await logger('reservation', {
        type,
        text,
        context,
        error,
        userId: context.userId,
        requestId: context.requestId,
    });
};

/**
 * Wrapper for logging authentication operations
 */
export const logAuth = async (
    text: string,
    context: Record<string, any>,
    type: LogLevel = 'INFO',
    error?: Error
): Promise<void> => {
    await logger('auth', {
        type,
        text,
        context,
        error,
    });
};

/**
 * Wrapper for logging worker queue operations
 */
export const logWorker = async (
    text: string,
    context: Record<string, any>,
    type: LogLevel = 'INFO',
    error?: Error
): Promise<void> => {
    await logger('worker', {
        type,
        text,
        context,
        error,
    });
};