import test from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_STATUS_LABELS,
  classifyAvatarFailure,
  connectAvatarStream,
} from "./teacherAvatarManager.js";

test("insufficient credits activates fallback immediately and prevents repeated retries", async () => {
  let createCalls = 0;
  const statuses = [];
  const fallbacks = [];

  const firstAttempt = await connectAvatarStream({
    avatarConfig: { streaming_configured: true, credits_exhausted: false },
    creditsExhausted: false,
    avatarId: "avatar_1",
    createSession: async () => {
      createCalls += 1;
      const err = new Error("Payment required");
      err.response = {
        status: 402,
        data: {
          detail: "LiveAvatar credits are insufficient.",
          fallback_reason: "insufficient_credits",
        },
      };
      throw err;
    },
    onStatusChange: (s) => statuses.push(s),
    onFallback: (meta) => fallbacks.push(meta),
  });

  assert.equal(firstAttempt.connected, false);
  assert.equal(firstAttempt.mode, "fallback");
  assert.equal(firstAttempt.reason, "insufficient_credits");
  assert.equal(firstAttempt.stopAutoRetry, true);
  assert.equal(statuses.at(-1), "fallback");
  assert.equal(AVATAR_STATUS_LABELS.fallback, "Classroom Voice + Board Active");
  assert.equal(createCalls, 1);

  const secondAttempt = await connectAvatarStream({
    avatarConfig: { streaming_configured: true, credits_exhausted: false },
    creditsExhausted: true,
    avatarId: "avatar_1",
    createSession: async () => {
      createCalls += 1;
      return {};
    },
    onStatusChange: (s) => statuses.push(s),
    onFallback: (meta) => fallbacks.push(meta),
  });

  assert.equal(secondAttempt.connected, false);
  assert.equal(secondAttempt.reason, "insufficient_credits");
  assert.equal(createCalls, 1);
  assert.equal(fallbacks.length, 2);
});

test("API auth failure and upstream session errors activate fallback cleanly", async () => {
  const authMeta = classifyAvatarFailure({
    response: { status: 502, data: { fallback_reason: "auth_failed", detail: "Auth failed" } },
  });
  assert.equal(authMeta.reason, "auth_failed");
  assert.equal(authMeta.stopAutoRetry, true);

  const statuses = [];
  const res = await connectAvatarStream({
    avatarConfig: { streaming_configured: true },
    avatarId: "avatar_1",
    createSession: async () => {
      const err = new Error("Session creation failed");
      err.response = { status: 502, data: { fallback_reason: "session_failed" } };
      throw err;
    },
    onStatusChange: (s) => statuses.push(s),
  });

  assert.equal(res.connected, false);
  assert.equal(res.mode, "fallback");
  assert.equal(res.reason, "session_failed");
  assert.equal(statuses.at(-1), "fallback");
});

test("WebRTC SDP failure triggers fallback without leaving dangling session", async () => {
  let stoppedId = null;
  let closedPc = false;
  const statuses = [];

  const res = await connectAvatarStream({
    avatarConfig: { streaming_configured: true },
    avatarId: "avatar_1",
    createSession: async () => ({
      session_id: "sess_webrtc_fail",
      sdp: { type: "offer", sdp: "v=0..." },
      ice_servers: [],
    }),
    createPeerConnection: () => ({
      connectionState: "connecting",
      iceConnectionState: "checking",
      setRemoteDescription: async () => {
        throw new Error("ICE failed");
      },
      createAnswer: async () => ({ type: "answer", sdp: "v=0" }),
      setLocalDescription: async () => {},
      close: () => {
        closedPc = true;
      },
    }),
    startSession: async () => ({ ok: true }),
    stopSession: async ({ session_id }) => {
      stoppedId = session_id;
    },
    onStatusChange: (s) => statuses.push(s),
  });

  assert.equal(res.connected, false);
  assert.equal(res.mode, "fallback");
  assert.equal(res.reason, "webrtc_failed");
  assert.equal(closedPc, true);
  assert.equal(stoppedId, "sess_webrtc_fail");
  assert.equal(statuses.at(-1), "fallback");
});

test("LiveKit avatar connection binds video/audio tracks, syncs speakAndWait via speak_ended, and falls back on track drop", async () => {
  const listeners = {};
  const published = [];
  const attachedTracks = [];
  const statuses = [];
  const fallbacks = [];

  const res = await connectAvatarStream({
    avatarConfig: { streaming_configured: true },
    avatarId: "513fd1b7-7ef9-466d-9af2-344e51eeb833",
    voiceId: "de5574fc-009e-4a01-a881-9919ef8f5a0c",
    createSession: async (payload) => {
      assert.equal(payload.voice_id, "de5574fc-009e-4a01-a881-9919ef8f5a0c");
      return {
        session_id: "la_live_1",
        livekit_url: "wss://livekit.example.com",
        livekit_client_token: "lk_tok",
      };
    },
    createLiveKitRoom: async () => ({
      on: (event, cb) => {
        listeners[event] = cb;
      },
      connect: async () => {
        // Simulate real remote video & audio tracks arriving over WebRTC
        listeners.trackSubscribed?.({ kind: "video", sid: "vid_track_1" });
        listeners.trackSubscribed?.({ kind: "audio", sid: "aud_track_1" });
      },
      disconnect: async () => {},
      localParticipant: {
        publishData: async (bytes) => {
          const msg = JSON.parse(new TextDecoder().decode(bytes));
          published.push(msg);
          if (msg.event_type === "avatar.speak_text") {
            setTimeout(() => {
              listeners.dataReceived?.(
                new TextEncoder().encode(JSON.stringify({ event_type: "avatar.speak_ended" }))
              );
            }, 10);
          }
        },
      },
    }),
    onTrackSubscribed: (track) => attachedTracks.push(track.kind),
    stopSession: async () => {},
    onStatusChange: (s) => statuses.push(s),
    onFallback: (m) => fallbacks.push(m),
  });

  assert.equal(res.connected, true);
  assert.equal(res.mode, "live");
  assert.deepEqual(attachedTracks, ["video", "audio"]);
  assert.equal(statuses.at(-1), "live");
  assert.equal(AVATAR_STATUS_LABELS.live, "Live AI Avatar Connected");

  const spoke = await res.speakAndWait("Welcome to today's lesson.");
  assert.equal(spoke, true);
  assert.equal(published[0].event_type, "avatar.speak_text");
  assert.ok(published[0].event_id);
  assert.equal(published[0].text, "Welcome to today's lesson.");

  // Simulate mid-lesson WebRTC video track unsubscribing
  listeners.trackUnsubscribed?.({ kind: "video" });
  assert.equal(statuses.at(-1), "fallback");
  assert.equal(fallbacks.at(-1).reason, "webrtc_failed");
});

test("LiveKit falls back cleanly without fake connection if no remote video track arrives", async () => {
  let stoppedId = null;
  const statuses = [];

  const res = await connectAvatarStream({
    avatarConfig: { streaming_configured: true },
    avatarId: "avatar_no_video",
    videoTrackWaitMs: 35,
    createSession: async () => ({
      session_id: "la_no_video",
      livekit_url: "wss://livekit.example.com",
      livekit_client_token: "lk_tok",
    }),
    createLiveKitRoom: async () => ({
      on: () => {},
      connect: async () => {},
      disconnect: async () => {},
    }),
    stopSession: async ({ session_id }) => {
      stoppedId = session_id;
    },
    onStatusChange: (s) => statuses.push(s),
  });

  assert.equal(res.connected, false);
  assert.equal(res.mode, "fallback");
  assert.equal(res.reason, "webrtc_failed");
  assert.equal(stoppedId, "la_no_video");
  assert.equal(statuses.at(-1), "fallback");
});

test("WebRTC SDP avatar connection succeeds then falls back on mid-lesson ICE failure", async () => {
  const statuses = [];
  const fallbacks = [];
  let pcInstance = null;

  const res = await connectAvatarStream({
    avatarConfig: { streaming_configured: true },
    avatarId: "avatar_sdp",
    createSession: async () => ({
      session_id: "sess_sdp_live",
      sdp: { type: "offer", sdp: "v=0..." },
      ice_servers: [],
    }),
    createPeerConnection: () => {
      pcInstance = {
        connectionState: "connected",
        iceConnectionState: "connected",
        setRemoteDescription: async () => {},
        createAnswer: async () => ({ type: "answer", sdp: "v=0..." }),
        setLocalDescription: async () => {},
        close: () => {},
      };
      return pcInstance;
    },
    startSession: async () => ({ ok: true }),
    stopSession: async () => {},
    onStatusChange: (s) => statuses.push(s),
    onFallback: (m) => fallbacks.push(m),
  });

  assert.equal(res.connected, true);
  assert.equal(res.mode, "live");
  assert.equal(statuses.at(-1), "live");

  pcInstance.connectionState = "failed";
  pcInstance.onconnectionstatechange();
  assert.equal(statuses.at(-1), "fallback");
  assert.equal(fallbacks.at(-1).reason, "webrtc_failed");
});
