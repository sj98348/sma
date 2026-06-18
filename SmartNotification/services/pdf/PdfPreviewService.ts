export class PdfPreviewService {
  public static isPdfFile(fileName: string, mimeType?: string): boolean {
    const name = (fileName || "").trim().toLowerCase();
    const mime = (mimeType || "").trim().toLowerCase();

    return mime.includes("pdf") || name.endsWith(".pdf");
  }

  public static async createObjectUrlFromFile(file: File): Promise<string> {
    if (!this.isPdfFile(file.name, file.type)) {
      throw new Error("Select a PDF file.");
    }

    return URL.createObjectURL(file);
  }

  public static revokeObjectUrl(objectUrl?: string): void {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}