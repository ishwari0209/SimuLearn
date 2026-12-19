// Feature flags for P2 / optional study-plan features.
// Flip to false to hide a feature cleanly — UI already checks these.
export const STUDY_PLAN_FLAGS = {
  conceptMap: false, // P2: prerequisite graph
  exportShare: false, // P2: read-only share links (PDF + ICS always on)
  planVersions: true, // version history + restore
  remedialPlan: true, // remedial micro-plan suggestion
  focusTimer: true, // Pomodoro per task
  flashcards: true, // SM-2 flashcards + cheat-sheet notes
  deepLinks: true, // Ask-AI / Make-a-video links
};
