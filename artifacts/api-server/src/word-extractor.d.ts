declare module "word-extractor" {
  class WordExtractor {
    extract(source: Buffer | string): Promise<{
      getBody(): string;
      getHeaders(): string;
      getFooters(): string;
    }>;
  }
  export default WordExtractor;
}
