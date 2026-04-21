// Minimal module declaration for the untyped `heic-convert` package.
// The runtime API is documented at https://github.com/catdad-experiments/heic-convert.
// We only use the Buffer → JPEG path in src/lib/services/image-convert.ts.

declare module "heic-convert" {
  interface ConvertOptions {
    buffer: Buffer;
    format: "JPEG" | "PNG";
    quality?: number;
  }
  const convert: (opts: ConvertOptions) => Promise<Buffer | ArrayBuffer>;
  export default convert;
}
