import { describe, expect, it } from "vitest";
import { describeUploads, safeUploadName, uploadKind, zipFolder } from "./codron-uploads";

describe("codron uploads", () => {
  it("classifies attachments", () => {
    expect(uploadKind("Spec.PDF")).toBe("pdf");
    expect(uploadKind("x", "application/x-zip-compressed")).toBe("zip");
    expect(uploadKind("notes.md")).toBe("text");
    expect(uploadKind("data.bin", "application/octet-stream")).toBeNull();
  });
  it("makes safe names", () => {
    expect(safeUploadName("../../etc/passwd")).toBe("passwd");
    expect(safeUploadName("..hidden")).toBe("hidden");
    expect(safeUploadName("My Design (v2).zip")).toBe("My-Design-v2-.zip");
    expect(safeUploadName("")).toBe("file");
    expect(zipFolder("site.zip")).toBe("uploads/site");
  });
  it("describes uploads for the agent", () => {
    const text = describeUploads([
      {
        name: "a.zip",
        kind: "zip",
        path: "uploads/a.zip",
        extracted: "uploads/a",
        entries: ["index.html"],
      },
      { name: "b.pdf", kind: "pdf", path: "uploads/b.pdf", extracted: "uploads/b.pdf.txt" },
    ]);
    expect(text).toContain("unpacked into uploads/a (1 files, e.g. index.html)");
    expect(text).toContain("its text is in uploads/b.pdf.txt");
    expect(describeUploads([])).toBe("");
  });
});
