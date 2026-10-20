/**
 * Compatibility exports for the existing upload workflows. File bytes and
 * metadata are now stored in the same Firebase Storage bucket as the app.
 */
export {
  createSignedUploadUrl,
  objectExists,
  downloadObject,
  deleteObjects,
} from "./gcs-storage.server";
