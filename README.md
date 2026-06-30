# @boruto_vk7/opus-ogg

> **High-performance audio conversion engine for Node.js.**  
> Seamless OGG Opus encoding for WhatsApp (iOS/Android) and Discord.js.

---

### Core Capabilities

*   **WhatsApp iOS Compatibility**: Automatic mono-downmixing for native iPhone support.
*   **Native Ogg/Opus Demuxer**: Built-in frame extraction for `@discordjs/voice` (no `prism-media` required).
*   **Smart Provisioning**: Automatic FFmpeg binary resolution for Windows, Linux, and macOS.
*   **Zero-Latency Streaming**: Optimized piping architecture for minimal CPU and memory footprint.
*   **Termux Optimized**: Fully compatible with Android environments via Termux.

---

### Installation

```bash
npm install @boruto_vk7/opus-ogg
```

*Note: In Termux environments, manual installation of FFmpeg is required via `pkg install ffmpeg`.*

---

### Implementation Examples

#### WhatsApp Voice Messaging
Ensures full compatibility with iOS devices by enforcing mono-channel OGG Opus.

```javascript
const { EngineOgg } = require('@boruto_vk7/opus-ogg');
const fs = require('fs');

const stream = EngineOgg('./audio.mp3', {
  profile: 'voip',
  forceStereo: false
});

stream.pipe(fs.createWriteStream('./output.ogg'));
```

#### Discord.js Audio Resource
Direct extraction of raw Opus packets for high-efficiency voice streaming.

```javascript
const { EngineOgg, OggToOpusStream } = require('@boruto_vk7/opus-ogg');
const { createAudioResource, StreamType } = require('@discordjs/voice');

const oggStream = EngineOgg('https://example.com/audio.mp3', {
  profile: 'audio',
  forceStereo: true
});

const opusStream = OggToOpusStream(oggStream);

const resource = createAudioResource(opusStream, {
  inputType: StreamType.Opus
});
```

---

### API Specification

#### `EngineOgg(input, options)`
Returns a `Readable` stream of OGG Opus data.

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `input` | `string \| Readable` | Local path, URL, or readable stream. |
| `options.profile` | `'voip' \| 'audio'` | Voice vs. Music optimization. |
| `options.forceStereo` | `boolean` | Enforce 2-channel output (not for WhatsApp iOS). |
| `options.bitrate` | `string` | Target bitrate (e.g., `64k`, `128k`). |
| `options.ffmpegPath` | `string` | Optional path to a custom FFmpeg binary. |

#### `OggToOpusStream(oggStream)`
A native demuxer that transforms OGG Opus data into raw Opus packets (Buffers).

#### `EngineOggFile(id, input, options)`
Async utility to convert and store audio in a temporary file. Returns `Promise<string>`.

---

### License
MIT

---

**Developed by eduh_dev021 ([Borutovk7](https://github.com/Borutovk7))**
