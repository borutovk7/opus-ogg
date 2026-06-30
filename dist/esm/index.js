import * as fs from 'node:fs';
import * as path from 'node:path';
import * as https from 'node:https';
import * as http from 'node:http';
import { spawn } from 'node:child_process';
import { Readable, PassThrough } from 'node:stream';
import * as os from 'node:os';
import { OggDemuxer } from './oggDemuxer'; // Import the new demuxer
// Fallback to system ffmpeg if local bin is not found
let ffmpegPath = 'ffmpeg';
/**
 * Resolves the path to the FFmpeg binary.
 * Priority:
 * 1. Local bin/ folder (downloaded via postinstall)
 * 2. System PATH
 */
function resolveFFmpeg() {
    const possiblePaths = [
        path.join(process.cwd(), 'bin', os.platform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'),
        path.join(__dirname, '..', '..', 'bin', os.platform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'),
        path.join(__dirname, '..', 'bin', os.platform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
    ];
    for (const p of possiblePaths) {
        try {
            if (fs.existsSync(p))
                return p;
        }
        catch { /* ignore */ }
    }
    return 'ffmpeg';
}
try {
    ffmpegPath = resolveFFmpeg();
}
catch {
    ffmpegPath = 'ffmpeg';
}
/**
 * Converts audio to OGG Opus compatible with WhatsApp (iPhone) and Discord.
 * Optimized for ultra-low latency and minimal CPU stress using streaming.
 */
export function EngineOgg(input, options = {}) {
    const outputStream = new PassThrough({ highWaterMark: 128 * 1024 });
    const channels = options.forceStereo ? 2 : 1;
    const profile = options.profile || 'voip';
    const bitrate = options.bitrate || (profile === 'audio' ? '128k' : '64k');
    const bin = options.ffmpegPath || ffmpegPath;
    const args = [
        '-hide_banner',
        '-loglevel', 'error',
        '-probesize', '32',
        '-analyzeduration', '0',
        '-i', 'pipe:0',
        '-vn',
        '-c:a', 'libopus',
        '-ac', channels.toString(),
        '-ar', '48000',
        '-b:a', bitrate,
        '-application', profile,
        '-vbr', 'on',
        '-compression_level', '0',
        '-frame_duration', '20',
        '-map_metadata', '-1',
        '-f', 'opus',
        'pipe:1'
    ];
    const ffmpeg = spawn(bin, args);
    // Handle Input
    if (typeof input === 'string') {
        if (/^https?:\/\//.test(input)) {
            const lib = input.startsWith('https') ? https : http;
            lib.get(input, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
                if (res.statusCode !== 200) {
                    outputStream.emit('error', new Error(`HTTP ${res.statusCode}`));
                    return;
                }
                res.pipe(ffmpeg.stdin);
            }).on('error', (err) => {
                outputStream.emit('error', err);
            });
        }
        else {
            if (!fs.existsSync(input)) {
                outputStream.emit('error', new Error(`File not found: ${input}`));
            }
            else {
                fs.createReadStream(input).pipe(ffmpeg.stdin);
            }
        }
    }
    else if (input instanceof Readable) {
        input.pipe(ffmpeg.stdin);
    }
    // Handle Output
    ffmpeg.stdout.pipe(outputStream);
    // Error Handling
    ffmpeg.on('error', (err) => {
        if (err.code === 'ENOENT') {
            const msg = `FFmpeg not found at "${bin}". Please ensure it is installed.`;
            outputStream.emit('error', new Error(msg));
        }
        else {
            outputStream.emit('error', err);
        }
    });
    ffmpeg.stdin.on('error', () => { });
    return outputStream;
}
/**
 * Converts an Ogg Opus stream into a stream of raw Opus packets,
 * suitable for `@discordjs/voice` with `StreamType.Opus`.
 *
 * @param oggInput A Readable stream containing Ogg Opus data.
 * @returns A Readable stream emitting raw Opus packets (Buffers).
 */
export function OggToOpusStream(oggInput) {
    const demuxer = new OggDemuxer();
    oggInput.pipe(demuxer);
    return demuxer;
}
/**
 * Legacy support for file-based conversion (Async)
 */
export async function EngineOggFile(id, input, options = {}) {
    const TEMP_DIR = path.resolve(process.cwd(), 'temp_audio');
    if (!fs.existsSync(TEMP_DIR))
        fs.mkdirSync(TEMP_DIR, { recursive: true });
    const ts = Date.now();
    const outputFile = path.join(TEMP_DIR, `out_${id}_${ts}.ogg`);
    const stream = EngineOgg(input, options);
    const writeStream = fs.createWriteStream(outputFile);
    return new Promise((resolve, reject) => {
        stream.pipe(writeStream);
        writeStream.on('finish', () => resolve(outputFile));
        writeStream.on('error', reject);
        stream.on('error', reject);
    });
}
export default EngineOgg;
