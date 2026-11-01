import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// TEMPORARY: file was accidentally emptied; full restore follows in next commit via app sync.
export function ChatWindow({ chatId }: { chatId: string }) {
  return (
    <div className="flex h-dvh items-center justify-center p-6 text-sm text-muted-foreground">
      Restoring chat UI… refresh in a moment. ({chatId})
    </div>
  );
}
