import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { UploadCloud, FileText, Loader2 } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { ACCEPTED_FILE_TYPES, MAX_UPLOAD_MB } from "../constants";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Field, inputCls } from "./ui/Field";
import { Badge } from "./ui/Badge";

const TABS = [
  { id: "topic", labelKey: "studyPlan.source.tabTopic" },
  { id: "upload", labelKey: "studyPlan.source.tabUpload" },
  { id: "materials", labelKey: "studyPlan.source.tabMaterials" },
];

/** Step 1 source picker: topic text | file upload | existing material. */
export function SourceStep({ value, onChange, materials, onUploaded }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState(value.type || "topic");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  const select = (patch) => {
    onChange({ ...value, ...patch, type: tab === "topic" ? "topic" : tab === "upload" ? "upload" : "material" });
  };

  const handleFile = async (file) => {
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx", "pptx"].includes(ext)) {
      setError(t("studyPlan.source.badType"));
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError(t("studyPlan.source.tooBig", { mb: MAX_UPLOAD_MB }));
      return;
    }
    setUploading(true);
    setProgress(0);
    try {
      const { data } = await studyPlanApi.uploadMaterial(file, (e) => {
        if (e.total) setProgress(Math.round((e.loaded / e.total) * 100));
      });
      onUploaded?.(data);
      select({ material_id: data.id, topic: data.filename });
    } catch (e) {
      setError(e?.response?.data?.detail?.message || t("studyPlan.source.uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            role="tab"
            aria-selected={tab === tb.id}
            onClick={() => setTab(tb.id)}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              tab === tb.id
                ? "bg-white text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
            }`}
          >
            {t(tb.labelKey)}
          </button>
        ))}
      </div>

      {tab === "topic" && (
        <div className="space-y-4">
          <Field label={t("studyPlan.source.topicLabel")}>
            <input
              className={inputCls}
              placeholder={t("studyPlan.source.topicPlaceholder")}
              value={value.topic || ""}
              onChange={(e) => select({ topic: e.target.value })}
            />
          </Field>
          <Field label={t("studyPlan.source.focusLabel")} hint={t("studyPlan.source.focusHint")}>
            <input
              className={inputCls}
              placeholder={t("studyPlan.source.focusPlaceholder")}
              value={value.focus || ""}
              onChange={(e) => select({ focus: e.target.value })}
            />
          </Field>
        </div>
      )}

      {tab === "upload" && (
        <div className="space-y-3">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          onClick={() => fileRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
            dragOver
              ? "border-sp-500 bg-sp-50 dark:bg-sp-950"
              : "border-slate-300 hover:border-sp-400 dark:border-slate-700"
          }`}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}
          aria-label={t("studyPlan.source.dropzone")}
        >
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          {uploading ? (
            <>
              <Loader2 className="mb-2 h-8 w-8 animate-spin text-sp-500" />
              <div className="h-2 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-full bg-sp-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-2 text-sm text-slate-500">{progress}%</p>
            </>
          ) : (
            <>
              <UploadCloud className="mb-2 h-8 w-8 text-slate-400" />
              <p className="font-medium">{t("studyPlan.source.dropHint")}</p>
              <p className="mt-1 text-xs text-slate-400">
                PDF, DOCX, PPTX · max {MAX_UPLOAD_MB} MB
              </p>
              {value.material_id && (
                <Badge tone="green" className="mt-3">{t("studyPlan.source.uploaded")}</Badge>
              )}
            </>
          )}
        </div>
        {error && <p className="mt-2 text-sm text-red-500" role="alert">{error}</p>}
        </div>
      )}

      {tab === "materials" && (
        <div className="space-y-2">
          {materials.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {t("studyPlan.source.noMaterials")}
            </p>
          ) : (
            materials.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => select({ material_id: m.id, topic: m.filename })}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                  value.material_id === m.id
                    ? "border-sp-500 bg-sp-50 dark:bg-sp-950"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                }`}
              >
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate font-medium">{m.filename}</span>
                <span className="text-xs text-slate-400">{m.type?.toUpperCase()}</span>
              </button>
            ))
          )}
        </div>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="mt-4"
        onClick={() => fileRef.current?.click()}
      >
        <UploadCloud className="h-3.5 w-3.5" /> {t("studyPlan.source.uploadAnother")}
      </Button>
    </Card>
  );
}
