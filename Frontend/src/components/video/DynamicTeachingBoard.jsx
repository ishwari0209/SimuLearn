import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  FunctionSquare,
  Hand,
  Lightbulb,
  Loader2,
  MessageSquareText,
  PenTool,
  Presentation,
  Sparkles,
} from "lucide-react";
import { useMemo } from "react";
import { EASE_OUT } from "../../lib/motion";
import { computeBoardState } from "../../lib/teachingBoardSync";

export function DynamicTeachingBoard({
  session,
  segment,
  segmentIndex,
  totalSegments,
  sentenceIndex,
  playbackState,
  qaOverlay,
  previewFullBoard,
  onTogglePreviewFullBoard,
  onDismissQaOverlay,
  onSelectSegment,
}) {
  const segmentCompleted = (session?.current_segment_index || 0) > segmentIndex;

  const board = useMemo(
    () =>
      computeBoardState({
        segment,
        sentenceIndex,
        playbackState,
        previewFullBoard,
        segmentCompleted,
      }),
    [previewFullBoard, playbackState, segment, segmentCompleted, sentenceIndex]
  );

  if (!segment) return null;

  const isNarrating = playbackState === "teaching" || playbackState === "paused";
  const progressPct = Math.round((board.progressRatio || 0) * 100);
  const langAttr = session?.language || "en";

  return (
    <div
      lang={langAttr}
      data-testid="dynamic-teaching-board"
      className="p-4 sm:p-6 space-y-4 w-full"
    >
      {/* Smartboard Header & Live Sync Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-teal-200/70">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-700 text-white text-[11px] font-semibold shadow-2xs">
              <Presentation className="w-3.5 h-3.5" />
              Digital Teaching Board
            </span>
            <span className="text-[11px] font-semibold text-teal-900 bg-white/90 border border-teal-200 px-2.5 py-0.5 rounded-full">
              Segment {segmentIndex + 1} / {totalSegments}
            </span>
            {qaOverlay && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                <Hand className="w-3 h-3" />
                Live Doubt Board
              </span>
            )}
          </div>
          <h4 className="font-display font-bold text-lg sm:text-2xl text-stone-900 leading-snug">
            {segment.title}
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!qaOverlay && (
            <button
              type="button"
              onClick={onTogglePreviewFullBoard}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
                previewFullBoard
                  ? "bg-teal-700 text-white border-teal-700"
                  : "bg-white/95 text-stone-700 border-stone-200 hover:border-teal-300"
              }`}
              title="Switch between step-by-step live sync and full slide preview"
            >
              <Eye className="w-3.5 h-3.5" />
              {previewFullBoard ? "Showing Full Board" : "Synced With Speech"}
            </button>
          )}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={segmentIndex === 0}
              onClick={() => onSelectSegment(segmentIndex - 1)}
              className="p-1.5 rounded-lg border border-stone-200 bg-white/95 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
              aria-label="Previous segment"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={segmentIndex >= totalSegments - 1}
              onClick={() => onSelectSegment(segmentIndex + 1)}
              className="p-1.5 rounded-lg border border-stone-200 bg-white/95 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
              aria-label="Next segment"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Speech Sync Progress Strip */}
      {!qaOverlay && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-stone-600 font-medium">
            <span>
              {isNarrating
                ? `Explaining point ${board.activeSentenceIndex + 1} of ${Math.max(1, board.sentences.length)}`
                : `Slide overview · ${board.sentences.length} teaching points`}
            </span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-teal-100/90 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-teal-700"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
            />
          </div>
        </div>
      )}

      {/* Main Dynamic Smartboard Surface: Q&A doubt overlay or responsive multi-zone whiteboard */}
      <AnimatePresence mode="wait">
        {qaOverlay ? (
          <motion.div
            key={`qa-board-${qaOverlay.phase}-${qaOverlay.question}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            data-testid="qa-board-overlay"
            className="rounded-2xl border-2 border-teal-500/75 bg-white/95 p-5 sm:p-6 shadow-sm space-y-4 max-w-4xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-teal-100">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center">
                  <MessageSquareText className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                    {qaOverlay.phase === "listening"
                      ? "Listening to Your Question..."
                      : qaOverlay.phase === "thinking"
                        ? `${session.avatar_name} Is Preparing Your Answer...`
                        : `${session.avatar_name} Answering Live on Board`}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Lesson paused at Part {qaOverlay.resumeSegmentIndex + 1}, Point{" "}
                    {qaOverlay.resumeSentenceIndex + 1} — previous board restores automatically after answering.
                  </p>
                </div>
              </div>
              {qaOverlay.phase !== "thinking" && onDismissQaOverlay && (
                <button
                  type="button"
                  onClick={onDismissQaOverlay}
                  className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 cursor-pointer"
                >
                  Return to Lesson Board
                </button>
              )}
            </div>

            <div className="rounded-xl bg-stone-50 border border-stone-200 p-4 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Student Question
              </p>
              <p className="text-sm sm:text-base font-semibold text-stone-900">
                {qaOverlay.question || "Speak or type your question..."}
              </p>
            </div>

            {qaOverlay.phase === "thinking" && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs sm:text-sm font-medium">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700 shrink-0" />
                Writing classroom explanation using lesson context...
              </div>
            )}

            {qaOverlay.answer && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl bg-teal-50/80 border border-teal-200 p-4 space-y-2"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Teacher Answer
                </p>
                <p className="text-sm sm:text-base text-stone-900 leading-relaxed whitespace-pre-wrap">
                  {qaOverlay.answer}
                </p>
              </motion.div>
            )}

            {qaOverlay.diagramNote && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl bg-slate-900 text-teal-100 p-4 space-y-1.5 font-mono text-xs sm:text-sm overflow-x-auto"
              >
                <p className="text-[10px] font-sans font-bold uppercase tracking-wider text-teal-300">
                  Board Note / Mini Example
                </p>
                <pre className="whitespace-pre-wrap leading-relaxed">{qaOverlay.diagramNote}</pre>
              </motion.div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key={`segment-board-${segment.index}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="space-y-4"
          >
            {/* Handwritten-Style Live Teacher Marker Callout */}
            {board.currentSentence && (
              <motion.div
                key={`marker-${segment.index}-${board.activeSentenceIndex}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="rounded-xl border-l-4 border-l-teal-600 border border-teal-200/80 bg-[#FFFDF7]/95 px-4 py-3 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-800">
                    <PenTool className="w-3.5 h-3.5 text-teal-700" />
                    On the Whiteboard Now
                  </span>
                  {playbackState === "teaching" && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-pulse" />
                      Writing &amp; Explaining Live
                    </span>
                  )}
                </div>
                <p
                  className="text-sm sm:text-base text-teal-950 font-serif italic leading-relaxed"
                  data-testid="whiteboard-handwritten-line"
                >
                  “{board.currentSentence}”
                </p>
              </motion.div>
            )}

            {/* Wide 2-Column Smartboard Canvas on Desktop */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Board Column: Concept Definition, Live Spoken Beats, Notes */}
              <div className="lg:col-span-6 space-y-4">
                {board.showDefinition && (
                  <div
                    className={`rounded-xl border p-4 transition-all duration-200 ${
                      board.activeFocusZone === "definition" && isNarrating
                        ? "bg-white border-teal-500 ring-2 ring-teal-500/20 shadow-xs"
                        : "bg-white/95 border-stone-200"
                    }`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 flex items-center gap-1.5 mb-1.5">
                      <Lightbulb className="w-3.5 h-3.5" />
                      Concept &amp; Definition
                    </p>
                    <p className="text-sm sm:text-[15px] text-stone-800 leading-relaxed font-medium">
                      {segment.definition || segment.subtitles}
                    </p>
                  </div>
                )}

                {board.sentences.length > 0 && (
                  <div className="rounded-xl border border-stone-200 bg-white/95 p-4 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      Step-by-Step Spoken Explanation
                    </p>
                    <div className="space-y-1.5">
                      {board.sentences.map((sent, idx) => {
                        const isCurrent = idx === board.activeSentenceIndex;
                        const isSpoken = board.revealAll || idx <= board.activeSentenceIndex;
                        if (!isSpoken && isNarrating) {
                          return null;
                        }
                        return (
                          <motion.div
                            key={`${segment.index}-sent-${idx}`}
                            initial={{ opacity: 0, x: -4 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.2, ease: EASE_OUT }}
                            data-active-sentence={isCurrent ? "true" : "false"}
                            className={`px-3 py-2 rounded-lg border text-xs sm:text-sm leading-relaxed transition-all duration-200 ${
                              isCurrent
                                ? "bg-teal-50 border-teal-400 text-stone-900 font-semibold shadow-2xs"
                                : "bg-stone-50/70 border-stone-100 text-stone-600"
                            }`}
                          >
                            {sent}
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {board.visibleNotesCount > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-xl border bg-white/95 p-4 space-y-2 transition-all duration-200 ${
                      board.activeFocusZone === "notes" && isNarrating
                        ? "border-teal-500 ring-2 ring-teal-500/20 shadow-xs"
                        : "border-stone-200"
                    }`}
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-teal-700" />
                      Important Takeaways
                    </p>
                    <ul className="space-y-2">
                      {(segment.key_notes || []).slice(0, board.visibleNotesCount).map((note, idx) => (
                        <motion.li
                          key={`${segment.index}-note-${idx}`}
                          initial={{ opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: 0 }}
                          className="flex items-start gap-2 text-xs sm:text-sm text-stone-800"
                        >
                          <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                          <span>{note}</span>
                        </motion.li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </div>

              {/* Right Board Column: Visual Diagram, Formula, Code, Worked Example */}
              <div className="lg:col-span-6 space-y-4">
                {(board.visibleDiagramCount > 0 || board.showFormula || board.showCode) && (
                  <div
                    className={`rounded-xl border bg-white/95 p-4 space-y-3.5 transition-all duration-200 ${
                      ["diagram", "code", "formula"].includes(board.activeFocusZone) && isNarrating
                        ? "border-teal-500 ring-2 ring-teal-500/20 shadow-xs"
                        : "border-teal-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                        {segment.diagram_title || "Visual Concept Diagram"}
                      </p>
                      {(segment.diagram_steps || []).length > 0 && (
                        <span className="text-[11px] font-medium text-stone-400">
                          {board.visibleDiagramCount}/{(segment.diagram_steps || []).length} steps shown
                        </span>
                      )}
                    </div>

                    {board.visibleDiagramCount > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {(segment.diagram_steps || [])
                          .slice(0, board.visibleDiagramCount)
                          .map((step, i) => {
                            const isActiveStep = i === board.activeDiagramIndex && isNarrating;
                            return (
                              <motion.div
                                key={`${segment.index}-step-${i}`}
                                initial={{ opacity: 0, scale: 0.96 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.22, ease: EASE_OUT }}
                                className="flex items-center gap-2"
                              >
                                <div
                                  className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all duration-200 ${
                                    isActiveStep
                                      ? "bg-teal-700 text-white border-teal-700 shadow-sm"
                                      : "bg-teal-50 border-teal-200 text-stone-800"
                                  }`}
                                >
                                  {step}
                                </div>
                                {i < board.visibleDiagramCount - 1 && (
                                  <span className="text-teal-600 font-bold text-sm">→</span>
                                )}
                              </motion.div>
                            );
                          })}
                      </div>
                    )}

                    {board.showFormula && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 ${
                          board.activeFocusZone === "formula" && isNarrating
                            ? "bg-emerald-50 border-teal-500 text-teal-950"
                            : "bg-teal-50/70 border-teal-200 text-teal-950"
                        }`}
                      >
                        <FunctionSquare className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700 mb-0.5">
                            Key Formula / Rule
                          </p>
                          <p className="font-mono text-xs sm:text-sm font-semibold break-words">
                            {segment.formula}
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {board.showCode && (
                      <motion.pre
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`rounded-xl bg-slate-900 text-teal-100 p-4 text-xs sm:text-sm overflow-x-auto font-mono leading-relaxed border ${
                          board.activeFocusZone === "code" && isNarrating
                            ? "border-teal-400 ring-2 ring-teal-400/30"
                            : "border-slate-800"
                        }`}
                      >
                        <code>{segment.diagram_code}</code>
                      </motion.pre>
                    )}
                  </div>
                )}

                {board.showExample && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-xl border bg-white/95 p-4 space-y-2 transition-all duration-200 ${
                      board.activeFocusZone === "example" && isNarrating
                        ? "border-teal-500 ring-2 ring-teal-500/20 shadow-xs"
                        : "border-stone-200"
                    }`}
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-teal-700" />
                      Worked Example
                    </p>
                    <p className="text-xs sm:text-sm text-stone-800 whitespace-pre-wrap leading-relaxed">
                      {segment.worked_example}
                    </p>
                  </motion.div>
                )}
              </div>
            </div>

            {/* Active Lesson Key Terms (highlights term if mentioned in active speech) */}
            {(session?.key_terms || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-stone-500 mr-1">Key Terms:</span>
                {session.key_terms.map((term) => {
                  const mentionedNow =
                    board.currentSentence &&
                    board.currentSentence.toLowerCase().includes(term.toLowerCase());
                  return (
                    <span
                      key={term}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-colors ${
                        mentionedNow
                          ? "bg-teal-700 text-white border-teal-700 shadow-2xs"
                          : "bg-white/90 border-stone-200 text-stone-700"
                      }`}
                    >
                      {term}
                    </span>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
