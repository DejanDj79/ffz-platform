import type { PositionSizeResult } from "./types";

/** A mathematical sizing check, not a recommendation to enter a trade. */
export function evaluateSizingCheck(result: PositionSizeResult, challengeStatus?: string | null) {
  const reasons: string[] = [];
  if (challengeStatus === "FAILED" || challengeStatus === "CLOSED") reasons.push("The selected prop account is no longer active.");
  if (result.maxContracts < 1 || result.actualRisk <= 0) reasons.push("No contract fits the entered risk budget and applicable account limits.");
  return {
    fits: reasons.length === 0,
    label: reasons.length ? "NO VALID SIZE" : "SIZE CALCULATED",
    reasons: reasons.length ? reasons : ["Position size calculated from the entered values and applicable account limits. This is not a trade recommendation."],
  };
}
