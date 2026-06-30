import { Readable } from 'node:stream';
/**
 * EngineOgg Configuration Options
 */
export interface EngineOggOptions {
    profile?: 'voip' | 'audio';
    forceStereo?: boolean;
    bitrate?: string;
    preset?: string;
    ffmpegPath?: string;
}
/**
 * Converts audio to OGG Opus compatible with WhatsApp (iPhone) and Discord.
 * Optimized for ultra-low latency and minimal CPU stress using streaming.
 */
export declare function EngineOgg(input: string | Readable, options?: EngineOggOptions): Readable;
/**
 * Converts an Ogg Opus stream into a stream of raw Opus packets,
 * suitable for `@discordjs/voice` with `StreamType.Opus`.
 *
 * @param oggInput A Readable stream containing Ogg Opus data.
 * @returns A Readable stream emitting raw Opus packets (Buffers).
 */
export declare function OggToOpusStream(oggInput: Readable): Readable;
/**
 * Legacy support for file-based conversion (Async)
 */
export declare function EngineOggFile(id: string | number, input: string | Readable, options?: EngineOggOptions): Promise<string>;
export default EngineOgg;
