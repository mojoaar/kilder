import pino from 'pino';

export const logger = pino({ name: 'kilder', level: process.env.LOG_LEVEL ?? 'info' });
