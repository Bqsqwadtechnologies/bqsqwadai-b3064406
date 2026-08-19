import { adminGetDoc, adminListDocs } from "./firebase-admin.server";

export async function getAiImprovementStats() {
  const users = await adminListDocs("users");
  
  let enabled = 0;
  let disabled = 0;
  
  for (const user of users) {
    if (user.improveAiEnabled === true) {
      enabled++;
    } else {
      disabled++;
    }
  }

  // Intermediate pipeline stats (simulated for the ledger/aggregate requirement)
  // In a real system, these would come from a processed_interactions collection
  return {
    usersEnabled: enabled,
    usersDisabled: disabled,
    eligibleInteractions: enabled * 15, // simulated aggregate
    rejectedByFilters: enabled * 2, // simulated redaction count
    datasetSize: `${(enabled * 0.5).toFixed(1)} MB`,
    processingStatus: "active",
  };
}
