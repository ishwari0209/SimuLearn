import test from "node:test";
import assert from "node:assert/strict";
import {
  PIP_CORNERS,
  computeBoardState,
  cyclePipCorner,
  resolveSpeechLocale,
  selectMatchingSpeechVoice,
  splitTeachingSentences,
} from "./teachingBoardSync.js";

test("splits English, Hindi, and Marathi sentences accurately including Devanagari danda", () => {
  const en = splitTeachingSentences("Recursion calls itself. Always include a base case! Why?");
  assert.deepEqual(en, [
    "Recursion calls itself.",
    "Always include a base case!",
    "Why?",
  ]);

  const hi = splitTeachingSentences("पुनरावृत्ति एक महत्वपूर्ण तकनीक है। इसमें आधार शर्त आवश्यक होती है।");
  assert.deepEqual(hi, [
    "पुनरावृत्ति एक महत्वपूर्ण तकनीक है।",
    "इसमें आधार शर्त आवश्यक होती है।",
  ]);

  const mr = splitTeachingSentences("रिकर्शन म्हणजे स्वतःला कॉल करणारे फंक्शन। बेस केस नेहमी आवश्यक असते॥");
  assert.deepEqual(mr, [
    "रिकर्शन म्हणजे स्वतःला कॉल करणारे फंक्शन।",
    "बेस केस नेहमी आवश्यक असते॥",
  ]);

  assert.equal(resolveSpeechLocale("en"), "en-US");
  assert.equal(resolveSpeechLocale("hi"), "hi-IN");
  assert.equal(resolveSpeechLocale("mr"), "mr-IN");
});

test("progressively reveals board sections as narration advances without dumping all content at once", () => {
  const segment = {
    index: 0,
    title: "Binary Search Intuition",
    definition: "Binary search finds an element in a sorted array by halving the search space.",
    formula: "mid = low + (high - low) // 2",
    spoken_script:
      "First let us define binary search on sorted data. Notice the diagram flow from sorted bounds to midpoint. Look at the midpoint formula mid = low + (high - low) // 2. Consider searching for 23 in [4, 11, 18, 23, 35]. Remember to verify the array is sorted before applying it.",
    subtitles: "Binary search halves sorted data at each step.",
    diagram_title: "Search Range Reduction",
    diagram_steps: ["Sorted Array", "Check Midpoint", "Halve Range"],
    diagram_code: "while low <= high:\n    mid = (low + high) // 2",
    worked_example: "Array = [4, 11, 18, 23, 35], target = 23 -> mid index 2 is 18 -> search right.",
    key_notes: ["Requires sorted input", "O(log n) worst-case time"],
  };

  // Sentence 0 while teaching: definition & step 1 visible, code/example/notes hidden until reached
  const s0 = computeBoardState({ segment, sentenceIndex: 0, playbackState: "teaching" });
  assert.equal(s0.sentences.length, 5);
  assert.equal(s0.activeSentenceIndex, 0);
  assert.equal(s0.showDefinition, true);
  assert.equal(s0.visibleDiagramCount, 1);
  assert.equal(s0.activeDiagramIndex, 0);
  assert.equal(s0.showFormula, false);
  assert.equal(s0.showCode, false);
  assert.equal(s0.showExample, false);
  assert.equal(s0.visibleNotesCount, 0);
  assert.equal(s0.activeFocusZone, "definition");

  // Sentence 2: formula & code activate cleanly while diagram steps advance
  const s2 = computeBoardState({ segment, sentenceIndex: 2, playbackState: "teaching" });
  assert.equal(s2.showFormula, true);
  assert.equal(s2.showCode, true);
  assert.equal(s2.visibleDiagramCount, 2);
  assert.equal(s2.showExample, true);

  // Final sentence 4: all diagram steps, example & takeaways are visible and notes highlighted
  const s4 = computeBoardState({ segment, sentenceIndex: 4, playbackState: "teaching" });
  assert.equal(s4.visibleDiagramCount, 3);
  assert.equal(s4.showExample, true);
  assert.equal(s4.visibleNotesCount, 2);
  assert.equal(s4.activeFocusZone, "notes");

  // Manual full slide preview override reveals everything immediately
  const preview = computeBoardState({
    segment,
    sentenceIndex: 0,
    playbackState: "paused",
    previewFullBoard: true,
  });
  assert.equal(preview.visibleDiagramCount, 3);
  assert.equal(preview.showFormula, true);
  assert.equal(preview.showCode, true);
  assert.equal(preview.showExample, true);
  assert.equal(preview.visibleNotesCount, 2);
});

test("Picture-in-Picture corner cycling covers all 4 board corners safely", () => {
  assert.ok(PIP_CORNERS["bottom-right"]);
  let corner = "bottom-right";
  const visited = [corner];
  for (let i = 0; i < 4; i += 1) {
    corner = cyclePipCorner(corner);
    visited.push(corner);
  }
  assert.deepEqual(visited, [
    "bottom-right",
    "bottom-left",
    "top-left",
    "top-right",
    "bottom-right",
  ]);
});

test("selectMatchingSpeechVoice matches avatar gender and language without male/female mismatch", () => {
  const browserVoices = [
    { name: "Microsoft David - English (United States)", lang: "en-US" },
    { name: "Microsoft Zira - English (United States)", lang: "en-US" },
    { name: "Microsoft Hemant - Hindi (India)", lang: "hi-IN" },
    { name: "Microsoft Swara - Hindi (India)", lang: "hi-IN" },
  ];

  // Female avatar must pick Zira/Swara rather than David/Hemant
  assert.equal(
    selectMatchingSpeechVoice(browserVoices, "en", "female", "Ann Therapist")?.name,
    "Microsoft Zira - English (United States)"
  );
  assert.equal(
    selectMatchingSpeechVoice(browserVoices, "hi", "female", "Judy Teacher")?.name,
    "Microsoft Swara - Hindi (India)"
  );
  assert.equal(
    selectMatchingSpeechVoice(browserVoices, "mr", "female", "Annie")?.name,
    "Microsoft Swara - Hindi (India)"
  );

  // Male avatar must pick David/Hemant rather than Zira/Swara
  assert.equal(
    selectMatchingSpeechVoice(browserVoices, "en", "male", "Shawn Therapist")?.name,
    "Microsoft David - English (United States)"
  );
  assert.equal(
    selectMatchingSpeechVoice(browserVoices, "hi", "male", "Dexter Lawyer")?.name,
    "Microsoft Hemant - Hindi (India)"
  );
});
