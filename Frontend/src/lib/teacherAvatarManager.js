/**
 * Connection, LiveKit/WebRTC media-track binding, lip-sync speech event control,
 * and automatic Classroom Voice + Board fallback manager for AI Virtual Teacher.
 */

export const AVATAR_STATUS_LABELS = {
  live: "Live AI Avatar Connected",
  fallback: "Classroom Voice + Board Active",
};

const CREDIT_ERROR_RE =
  /insufficient|credit|credits|balance|quota|payment|billing|out_of_credits|limit_reached|4002|4003|exceeded/i;
const AUTH_ERROR_RE = /auth|invalid api key|unauthorized|forbidden|permission/i;

function makeEventId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function classifyAvatarFailure(err) {
  const status = err?.response?.status ?? err?.status ?? 0;
  const backendReason = err?.response?.data?.fallback_reason || err?.fallback_reason || "";
  const message = String(err?.response?.data?.detail || err?.message || "");

  if (backendReason === "insufficient_credits" || status === 402 || CREDIT_ERROR_RE.test(message)) {
    return { reason: "insufficient_credits", stopAutoRetry: true };
  }
  if (backendReason === "not_configured" || (status === 503 && /api[_\s]?key/i.test(message))) {
    return { reason: "not_configured", stopAutoRetry: true };
  }
  if (backendReason === "auth_failed" || status === 401 || status === 403 || AUTH_ERROR_RE.test(message)) {
    return { reason: "auth_failed", stopAutoRetry: true };
  }
  if (backendReason === "webrtc_failed") {
    return { reason: "webrtc_failed", stopAutoRetry: false };
  }
  return { reason: backendReason || "session_failed", stopAutoRetry: false };
}

function withTimeout(promise, ms, label) {
  if (!ms || ms <= 0) return promise;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(label || "Connection timed out");
      err.fallback_reason = "webrtc_failed";
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function connectAvatarStream({
  avatarConfig,
  creditsExhausted = false,
  avatarId,
  voiceId = null,
  language = "en",
  createSession,
  startSession,
  sendIce,
  stopSession,
  createPeerConnection,
  createLiveKitRoom,
  onMediaStream,
  onTrackSubscribed,
  onTrackUnsubscribed,
  onDataMessage,
  onStatusChange,
  onFallback,
  timeoutMs = 12000,
  videoTrackWaitMs = 6000,
}) {
  if (creditsExhausted || avatarConfig?.credits_exhausted) {
    const meta = { reason: "insufficient_credits", stopAutoRetry: true };
    onStatusChange?.("fallback");
    onFallback?.(meta);
    return { connected: false, mode: "fallback", ...meta };
  }

  if (!avatarConfig?.streaming_configured) {
    const meta = { reason: "not_configured", stopAutoRetry: true };
    onStatusChange?.("fallback");
    onFallback?.(meta);
    return { connected: false, mode: "fallback", ...meta };
  }

  onStatusChange?.("connecting");

  let created;
  try {
    created = await createSession({
      avatar_id: avatarId,
      quality: "medium",
      language,
      ...(voiceId ? { voice_id: voiceId } : {}),
    });
  } catch (err) {
    const meta = classifyAvatarFailure(err);
    onStatusChange?.("fallback");
    onFallback?.(meta);
    return { connected: false, mode: "fallback", ...meta };
  }

  const sessionId = created?.session_id || null;

  // LiveAvatar WebRTC via LiveKit Room
  if (created?.livekit_url && created?.livekit_client_token) {
    if (typeof createLiveKitRoom !== "function") {
      if (sessionId) await stopSession?.({ session_id: sessionId }).catch(() => {});
      const meta = { reason: "webrtc_failed", stopAutoRetry: false };
      onStatusChange?.("fallback");
      onFallback?.(meta);
      return { connected: false, mode: "fallback", ...meta };
    }

    let room = null;
    let videoReady = false;
    let resolveVideoReady = null;
    let speakWaiterResolve = null;

    const videoReadyPromise = new Promise((resolve) => {
      resolveVideoReady = resolve;
    });

    const handleSubscribedTrack = (track) => {
      if (!track) return;
      if (track.kind === "video") {
        videoReady = true;
        resolveVideoReady?.(true);
      }
      onTrackSubscribed?.(track);
    };

    try {
      room = await createLiveKitRoom();
      room.on?.("trackSubscribed", handleSubscribedTrack);
      room.on?.("trackUnsubscribed", (track) => {
        onTrackUnsubscribed?.(track);
        if (track?.kind === "video") {
          videoReady = false;
          speakWaiterResolve?.();
          speakWaiterResolve = null;
          onStatusChange?.("fallback");
          onFallback?.({ reason: "webrtc_failed", stopAutoRetry: false });
        }
      });
      room.on?.("dataReceived", (payload) => {
        try {
          const decoded = new TextDecoder().decode(payload);
          const parsed = JSON.parse(decoded);
          const evtType = parsed?.event_type || parsed?.event || "";
          if (evtType === "avatar.speak_ended") {
            speakWaiterResolve?.();
            speakWaiterResolve = null;
          }
          onDataMessage?.(parsed);
        } catch {}
      });
      room.on?.("disconnected", () => {
        speakWaiterResolve?.();
        speakWaiterResolve = null;
        onStatusChange?.("fallback");
        onFallback?.({ reason: "webrtc_failed", stopAutoRetry: false });
      });

      await withTimeout(
        room.connect(created.livekit_url, created.livekit_client_token),
        timeoutMs,
        "LiveAvatar WebRTC connection timed out"
      );

      // Attach any video/audio tracks that were already subscribed before connect() resolved
      const participants = room.remoteParticipants?.values?.();
      if (participants) {
        for (const participant of participants) {
          const pubs = participant?.trackPublications?.values?.();
          if (!pubs) continue;
          for (const pub of pubs) {
            if (pub?.isSubscribed && pub?.track) {
              handleSubscribedTrack(pub.track);
            }
          }
        }
      }

      // Require real remote video track before confirming "Live AI Avatar Connected"
      if (!videoReady && videoTrackWaitMs > 0) {
        await Promise.race([
          videoReadyPromise,
          new Promise((resolve) => setTimeout(() => resolve(false), videoTrackWaitMs)),
        ]);
      }

      if (!videoReady) {
        throw new Error("LiveAvatar remote video track did not arrive in time");
      }

      onStatusChange?.("live");

      const sendAgentControl = async (eventType, extra = {}) => {
        if (!room?.localParticipant?.publishData) return false;
        const payload = JSON.stringify({
          event_id: makeEventId(),
          event_type: eventType,
          session_id: sessionId || "",
          source_event_id: null,
          ...extra,
        });
        await room.localParticipant.publishData(new TextEncoder().encode(payload), {
          reliable: true,
          topic: "agent-control",
        });
        return true;
      };

      return {
        connected: true,
        mode: "live",
        transport: "livekit",
        sessionId,
        cleanup: async () => {
          speakWaiterResolve?.();
          speakWaiterResolve = null;
          try {
            await room.disconnect?.();
          } catch {}
          if (sessionId) {
            await stopSession?.({ session_id: sessionId }).catch(() => {});
          }
        },
        sendSpeakText: async (text) => sendAgentControl("avatar.speak_text", { text }),
        speakAndWait: async (text, shouldAbort) => {
          if (shouldAbort?.()) return false;
          let timer = null;
          const donePromise = new Promise((resolve) => {
            speakWaiterResolve = () => {
              if (timer) clearTimeout(timer);
              resolve(true);
            };
            const maxWaitMs = Math.min(18000, Math.max(2600, String(text || "").length * 95 + 2200));
            timer = setTimeout(() => {
              speakWaiterResolve = null;
              resolve(true);
            }, maxWaitMs);
          });

          const sent = await sendAgentControl("avatar.speak_text", { text });
          if (!sent) {
            if (timer) clearTimeout(timer);
            speakWaiterResolve = null;
            return false;
          }
          await donePromise;
          return true;
        },
        sendInterrupt: async () => {
          speakWaiterResolve?.();
          speakWaiterResolve = null;
          return sendAgentControl("avatar.interrupt");
        },
      };
    } catch {
      speakWaiterResolve?.();
      speakWaiterResolve = null;
      try {
        await room?.disconnect?.();
      } catch {}
      if (sessionId) await stopSession?.({ session_id: sessionId }).catch(() => {});
      const meta = { reason: "webrtc_failed", stopAutoRetry: false };
      onStatusChange?.("fallback");
      onFallback?.(meta);
      return { connected: false, mode: "fallback", ...meta };
    }
  }

  // Standard WebRTC SDP handshake path
  if (created?.sdp && typeof createPeerConnection === "function") {
    let pc = null;
    try {
      const iceServers = created.ice_servers2 || created.ice_servers || [];
      pc = createPeerConnection({ iceServers });

      const triggerDropFallback = () => {
        try {
          pc?.close?.();
        } catch {}
        if (sessionId) {
          stopSession?.({ session_id: sessionId }).catch(() => {});
        }
        onStatusChange?.("fallback");
        onFallback?.({ reason: "webrtc_failed", stopAutoRetry: false });
      };

      pc.ontrack = (event) => {
        if (event?.streams?.[0]) {
          onMediaStream?.(event.streams[0]);
        }
      };

      pc.onicecandidate = ({ candidate }) => {
        if (candidate && sessionId && sendIce) {
          sendIce({
            session_id: sessionId,
            candidate: candidate.toJSON ? candidate.toJSON() : candidate,
          }).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
          triggerDropFallback();
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (["failed", "closed"].includes(pc.iceConnectionState)) {
          triggerDropFallback();
        }
      };

      await pc.setRemoteDescription(created.sdp);
      const localAnswer = await pc.createAnswer();
      await pc.setLocalDescription(localAnswer);
      await withTimeout(
        startSession({
          session_id: sessionId,
          sdp: localAnswer,
        }),
        timeoutMs,
        "WebRTC avatar handshake timed out"
      );

      if (["failed", "closed"].includes(pc.connectionState) || pc.iceConnectionState === "failed") {
        throw new Error("WebRTC connection entered failed state");
      }

      onStatusChange?.("live");
      return {
        connected: true,
        mode: "live",
        transport: "webrtc",
        sessionId,
        cleanup: async () => {
          try {
            pc.onconnectionstatechange = null;
            pc.oniceconnectionstatechange = null;
            pc.close?.();
          } catch {}
          if (sessionId) {
            await stopSession?.({ session_id: sessionId }).catch(() => {});
          }
        },
      };
    } catch {
      try {
        pc?.close?.();
      } catch {}
      if (sessionId) await stopSession?.({ session_id: sessionId }).catch(() => {});
      const meta = { reason: "webrtc_failed", stopAutoRetry: false };
      onStatusChange?.("fallback");
      onFallback?.(meta);
      return { connected: false, mode: "fallback", ...meta };
    }
  }

  // Session payload lacked streaming transport metadata
  if (sessionId) await stopSession?.({ session_id: sessionId }).catch(() => {});
  const meta = { reason: "session_failed", stopAutoRetry: false };
  onStatusChange?.("fallback");
  onFallback?.(meta);
  return { connected: false, mode: "fallback", ...meta };
}
