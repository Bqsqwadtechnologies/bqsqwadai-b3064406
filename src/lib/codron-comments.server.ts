/** A32: comments on files/lines, stored in codronComments/{workspaceId} (server only). */
import { adminGetDoc, adminUpdateAtomic } from "@/lib/firebase-admin.server";
import { applyCommentOp, parseComments, type CommentActor, type CommentOp } from "@/lib/codron-comments";

const docPath = (wsId: string) => `codronComments/${wsId}`;

export async function listComments(wsId: string) {
  return parseComments((await adminGetDoc(docPath(wsId)).catch(() => null))?.items);
}

export async function changeComments(wsId: string, op: CommentOp, actor: CommentActor) {
  return adminUpdateAtomic(docPath(wsId), (cur) => {
    const next = applyCommentOp(parseComments(cur?.items), op, actor, new Date().toISOString());
    return {
      patch: { items: next as never, updatedAt: new Date().toISOString() },
      result: next,
    };
  });
}
