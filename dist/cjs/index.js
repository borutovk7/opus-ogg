"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.EngineOgg = EngineOgg;
exports.OggToOpusStream = OggToOpusStream;
exports.EngineOggFile = EngineOggFile;
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const https = __importStar(require("node:https"));
const http = __importStar(require("node:http"));
const node_child_process_1 = require("node:child_process");
const node_stream_1 = require("node:stream");
const os = __importStar(require("node:os"));
const oggDemuxer_1 = require("./oggDemuxer"); // Import the new demuxer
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
function EngineOgg(input, options = {}) {
    const outputStream = new node_stream_1.PassThrough({ highWaterMark: 128 * 1024 });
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
    const ffmpeg = (0, node_child_process_1.spawn)(bin, args);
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
    else if (input instanceof node_stream_1.Readable) {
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
function OggToOpusStream(oggInput) {
    const demuxer = new oggDemuxer_1.OggDemuxer();
    oggInput.pipe(demuxer);
    return demuxer;
}
/**
 * Legacy support for file-based conversion (Async)
 */
async function EngineOggFile(id, input, options = {}) {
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
exports.default = EngineOgg;
