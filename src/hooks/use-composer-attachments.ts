import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type ComposerAttachment = {
  id: string;
  file: File;
  name: string;
  contentType: string;
  size: number;
  previewUrl?: string;
  dataUrl?: string;
  progress: number;
  status: "uploading" | "ready" | "error";
  error?: string;
  lineCount?: number;
  textPreview?: string;
};

const MAX_SIZE = 20 * 1024 * 1024;
const MAX_FILES = 10;

const makeId = () => `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/**
 * Prepares chat attachments (reads them into data URLs) with smooth progress so the
 * composer can block sending until every file is fully processed.
 */
export function useComposerAttachments() {
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const readersRef = useRef(new Map<string, FileReader>());
  const seenRef = useRef(new Set<string>());

  const patch = useCallback((id: string, next: Partial<ComposerAttachment>) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, ...next } : a)));
  }, []);

  const process = useCallback(
    (item: ComposerAttachment) => {
      const reader = new FileReader();
      readersRef.current.set(item.id, reader);
      reader.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.min(95, Math.round((e.loaded / e.total) * 95));
        patch(item.id, { progress: pct, status: "uploading" });
      };
      reader.onload = () => {
        readersRef.current.delete(item.id);
        patch(item.id, { dataUrl: String(reader.result), progress: 100, status: "ready" });
        if (item.name.startsWith("pasted-text-") && item.contentType === "text/plain") {
          void item.file.text().then((text) => {
            patch(item.id, {
              lineCount: text.length > 0 ? text.split(/\r\n|\n|\r/).length : 0,
              textPreview: text.slice(0, 4000),
            });
          }).catch(() => {});
        }
      };
      reader.onerror = () => {
        readersRef.current.delete(item.id);
        patch(item.id, {
          status: "error",
          progress: 0,
          error: "Upload failed. Tap retry.",
        });
      };
      patch(item.id, { status: "uploading", progress: 5, error: undefined });
      reader.readAsDataURL(item.file);
    },
    [patch],
  );

  const add = useCallback(
    (incoming: FileList | File[] | null) => {
      if (!incoming) return;
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const accepted: ComposerAttachment[] = [];
      for (const file of list) {
        if (file.size > MAX_SIZE) {
          toast.error(`${file.name} is larger than 20MB.`);
          continue;
        }
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (seenRef.current.has(key)) continue; // guards duplicate taps
        seenRef.current.add(key);
        accepted.push({
          id: makeId(),
          file,
          name: file.name,
          contentType: file.type || "application/octet-stream",
          size: file.size,
          previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
          progress: 0,
          status: "uploading",
        });
      }
      if (accepted.length === 0) return;

      setAttachments((prev) => [...prev, ...accepted].slice(0, MAX_FILES));
      accepted.forEach(process);
    },
    [process],
  );

  const remove = useCallback((id: string) => {
    readersRef.current.get(id)?.abort();
    readersRef.current.delete(id);
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) {
        if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
        seenRef.current.delete(`${target.name}:${target.size}:${target.file.lastModified}`);
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const retry = useCallback(
    (id: string) => {
      setAttachments((prev) => {
        const target = prev.find((a) => a.id === id);
        if (target) process(target);
        return prev;
      });
    },
    [process],
  );

  const clear = useCallback(() => {
    readersRef.current.forEach((r) => r.abort());
    readersRef.current.clear();
    seenRef.current.clear();
    setAttachments((prev) => {
      prev.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
      return [];
    });
  }, []);

  useEffect(() => {
    return () => {
      readersRef.current.forEach((r) => r.abort());
      readersRef.current.clear();
    };
  }, []);

  const uploading = attachments.some((a) => a.status === "uploading");
  const failed = attachments.some((a) => a.status === "error");

  const readyParts = useCallback(
    () =>
      attachments
        .filter((a) => a.status === "ready" && a.dataUrl)
        .map((a) => ({
          name: a.name,
          contentType: a.contentType,
          url: a.dataUrl as string,
          size: a.size,
        })),
    [attachments],
  );

  return { attachments, add, remove, retry, clear, uploading, failed, readyParts };
}
