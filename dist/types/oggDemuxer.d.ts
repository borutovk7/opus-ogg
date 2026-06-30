import { Transform, TransformCallback } from 'node:stream';
/**
 * A Transform stream that demuxes Ogg Opus streams, extracting raw Opus packets.
 * It parses Ogg pages and emits individual Opus packets as Buffers.
 */
export declare class OggDemuxer extends Transform {
    private buffer;
    private currentGranulePosition;
    private bitstreamSerialNumber;
    private pageSequenceNumber;
    private opusHeadParsed;
    private opusTagsParsed;
    constructor();
    _transform(chunk: Buffer, encoding: BufferEncoding, callback: TransformCallback): void;
    _flush(callback: TransformCallback): void;
    private parseBuffer;
    private parsePageHeader;
    private processPacket;
}
