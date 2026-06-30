"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OggDemuxer = void 0;
const node_stream_1 = require("node:stream");
// Constants for Ogg parsing
const OGG_CAPTURE_PATTERN = 0x4f676753; // 'OggS'
const OGG_HEADER_SIZE = 27; // Fixed size of Ogg page header
// Opus header types
const OPUS_HEAD_SIGNATURE = Buffer.from('OpusHead');
const OPUS_TAGS_SIGNATURE = Buffer.from('OpusTags');
/**
 * A Transform stream that demuxes Ogg Opus streams, extracting raw Opus packets.
 * It parses Ogg pages and emits individual Opus packets as Buffers.
 */
class OggDemuxer extends node_stream_1.Transform {
    buffer;
    currentGranulePosition;
    bitstreamSerialNumber;
    pageSequenceNumber;
    opusHeadParsed;
    opusTagsParsed;
    constructor() {
        super({ readableObjectMode: true }); // Emits Opus packets as objects (Buffers)
        this.buffer = Buffer.alloc(0);
        this.currentGranulePosition = 0n;
        this.bitstreamSerialNumber = null;
        this.pageSequenceNumber = 0;
        this.opusHeadParsed = false;
        this.opusTagsParsed = false;
    }
    _transform(chunk, encoding, callback) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        this.parseBuffer();
        callback();
    }
    _flush(callback) {
        // Attempt to parse any remaining data in the buffer
        this.parseBuffer();
        if (this.buffer.length > 0) {
            this.emit('warn', `OggDemuxer: Remaining unparsed data in buffer: ${this.buffer.length} bytes`);
        }
        callback();
    }
    parseBuffer() {
        while (this.buffer.length >= OGG_HEADER_SIZE) {
            const header = this.parsePageHeader(this.buffer);
            if (!header) {
                // No valid OggS pattern found at current position, try to resync
                const nextOggS = this.buffer.indexOf(Buffer.from("OggS"), 1); // Search from next byte
                if (nextOggS === -1) {
                    // No more OggS patterns, clear buffer and wait for more data
                    this.buffer = Buffer.alloc(0);
                    break;
                }
                else {
                    // Resync: discard data until next OggS
                    this.emit("debug", `OggDemuxer: Resyncing, discarding ${nextOggS} bytes.`);
                    this.buffer = this.buffer.subarray(nextOggS);
                    continue;
                }
            }
            const pageLength = OGG_HEADER_SIZE + header.pageSegments + header.segmentTable.reduce((a, b) => a + b, 0);
            if (this.buffer.length < pageLength) {
                // Not enough data for the full page, wait for more
                break;
            }
            // Validate bitstream serial number for logical stream continuity
            if (this.bitstreamSerialNumber === null) {
                this.bitstreamSerialNumber = header.bitstreamSerialNumber;
            }
            else if (this.bitstreamSerialNumber !== header.bitstreamSerialNumber) {
                // This indicates a new logical bitstream, which is fine for concatenated Ogg files
                // For simplicity, we'll just reset state for the new stream
                this.bitstreamSerialNumber = header.bitstreamSerialNumber;
                this.opusHeadParsed = false;
                this.opusTagsParsed = false;
                this.pageSequenceNumber = 0;
                this.currentGranulePosition = 0n;
                this.emit('warn', `OggDemuxer: Detected new logical bitstream (serial: ${header.bitstreamSerialNumber})`);
            }
            // Check page sequence number for continuity (optional, but good for error detection)
            if (!(header.headerTypeFlag & 0x02) && header.pageSequenceNumber !== this.pageSequenceNumber) {
                this.emit("warn", `OggDemuxer: Page sequence discontinuity detected. Expected ${this.pageSequenceNumber}, got ${header.pageSequenceNumber}.`);
                // We can still try to process, but this might indicate corruption
            }
            this.pageSequenceNumber = header.pageSequenceNumber + 1;
            this.currentGranulePosition = header.granulePosition;
            // Extract packet data
            let packetOffset = OGG_HEADER_SIZE + header.pageSegments;
            let currentPacketBuffer = Buffer.alloc(0);
            for (let i = 0; i < header.segmentTable.length; i++) {
                const segmentLength = header.segmentTable[i];
                const segmentData = this.buffer.subarray(packetOffset, packetOffset + segmentLength);
                currentPacketBuffer = Buffer.concat([currentPacketBuffer, segmentData]);
                packetOffset += segmentLength;
                // If segment is less than 255, it's the end of a packet
                if (segmentLength < 255 || i === header.segmentTable.length - 1) {
                    this.processPacket(currentPacketBuffer);
                    currentPacketBuffer = Buffer.alloc(0);
                }
            }
            // Remove processed page from buffer
            this.buffer = this.buffer.subarray(pageLength);
        }
    }
    parsePageHeader(buffer) {
        // Check capture pattern 'OggS'
        // OGG_CAPTURE_PATTERN is 0x4f676753. buffer.readUInt32LE(0) reads 0x5367674f on little-endian systems.
        // So we need to compare with Buffer.from("OggS").readUInt32LE(0)
        if (buffer.readUInt32LE(0) !== Buffer.from("OggS").readUInt32LE(0)) {
            return null;
        }
        const header = {
            capturePattern: buffer.readUInt32LE(0),
            streamStructureVersion: buffer.readUInt8(4),
            headerTypeFlag: buffer.readUInt8(5),
            granulePosition: buffer.readBigInt64LE(6),
            bitstreamSerialNumber: buffer.readUInt32LE(14),
            pageSequenceNumber: buffer.readUInt32LE(18),
            pageChecksum: buffer.readUInt32LE(22),
            pageSegments: buffer.readUInt8(26),
            segmentTable: [],
        };
        // Read segment table
        const segmentTableOffset = OGG_HEADER_SIZE;
        for (let i = 0; i < header.pageSegments; i++) {
            header.segmentTable.push(buffer.readUInt8(segmentTableOffset + i));
        }
        return header;
    }
    processPacket(packet) {
        // The first two packets in an Ogg Opus stream are OpusHead and OpusTags
        if (!this.opusHeadParsed) {
            if (packet.subarray(0, 8).equals(OPUS_HEAD_SIGNATURE)) {
                // This is the OpusHead packet (identification header)
                // We don't need to emit it as a raw Opus frame for @discordjs/voice
                this.opusHeadParsed = true;
                this.emit("debug", `OggDemuxer: Parsed OpusHead packet. Length: ${packet.length}`);
            }
            else {
                this.emit("warn", `OggDemuxer: Expected OpusHead packet but got something else. Packet length: ${packet.length}, first 8 bytes: ${packet.subarray(0, 8).toString()}`);
                // Potentially a malformed stream or not an Opus stream
            }
            return;
        }
        if (!this.opusTagsParsed) {
            if (packet.subarray(0, 8).equals(OPUS_TAGS_SIGNATURE)) {
                // This is the OpusTags packet (comment header)
                // We don't need to emit it as a raw Opus frame for @discordjs/voice
                this.opusTagsParsed = true;
                this.emit("debug", `OggDemuxer: Parsed OpusTags packet. Length: ${packet.length}`);
            }
            else {
                this.emit("warn", `OggDemuxer: Expected OpusTags packet but got something else. Packet length: ${packet.length}, first 8 bytes: ${packet.subarray(0, 8).toString()}`);
                // Potentially a malformed stream or not an Opus stream
            }
            return;
        }
        // After OpusHead and OpusTags, all subsequent packets are raw Opus frames
        if (this.opusHeadParsed && this.opusTagsParsed) {
            this.emit("debug", `OggDemuxer: Emitting Opus packet. Length: ${packet.length}`);
            this.push(packet);
        }
        else {
            this.emit("debug", `OggDemuxer: Skipping non-Opus data before headers. Length: ${packet.length}`);
        }
    }
}
exports.OggDemuxer = OggDemuxer;
