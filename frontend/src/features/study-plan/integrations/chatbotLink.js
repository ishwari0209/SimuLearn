// Cross-feature deep links. These are navigation + query-param pre-fill ONLY —
// the target features own their side. Keep payloads small and stable.

export function chatbotLink({ topic, language, materialId } = {}) {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  if (language) params.set("lang", language);
  if (materialId) params.set("material", materialId);
  params.set("prefill", "1");
  return `/dashboard/chatbot?${params.toString()}`;
}

export function videoLink({ topic, level, language } = {}) {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  if (level) params.set("level", level);
  if (language) params.set("lang", language);
  params.set("prefill", "1");
  return `/dashboard/create-video?${params.toString()}`;
}
