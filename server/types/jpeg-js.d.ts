declare module 'jpeg-js' {
  export interface JpegDecodeOptions {
    useTArray?: boolean;
    colorTransform?: boolean;
    formatAsRGBA?: boolean;
    tolerantDecoding?: boolean;
    maxResolutionInMP?: number;
    maxMemoryUsageInMB?: number;
  }

  export interface RawImageData {
    width: number;
    height: number;
    data: Uint8Array;
    comments?: string[];
  }

  export interface EncodedImageData {
    data: Buffer;
    width: number;
    height: number;
  }

  export function decode(
    jpegData: Buffer | Uint8Array,
    opts?: JpegDecodeOptions,
  ): RawImageData;

  export function encode(
    imgData: {
      data: Uint8Array | Buffer;
      width: number;
      height: number;
    },
    quality?: number,
  ): EncodedImageData;

  const jpeg: {
    decode: typeof decode;
    encode: typeof encode;
  };

  export default jpeg;
}
