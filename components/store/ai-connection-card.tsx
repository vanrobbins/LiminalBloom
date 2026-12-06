// The Store panel's AI connection card (0.8.7 spec §4.1), shown only to someone with `ai.connect`. Not connected: Provider, API key,
// Test connection; after a good test the models and Save. Connected: the masked key line, Model, Replace key, the daily limit,
// Remove (confirm, Cancel first). The key lives only in this form's state until Save and is cleared after it; no reply carries it.

"use client";

import { Sparkles } from "lucide-react";
import { Label } from "radix-ui";
import { useId, useState } from "react";

import { changeAiModelAction, listAiModelsAction, removeAiConnectionAction, saveAiConnectionAction, setAiDailyCapAction, testAiKeyAction } from "@/app/(app)/store/ai-actions";
import { ActionDialog } from "@/components/company/action-dialog";
import { PanelSaveLine } from "@/components/planograms/panel-save-line";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { useInlineSave } from "@/components/ui/use-inline-save";
import { modelLabel } from "@/lib/ai/models";
import { PROVIDER_NAME } from "@/lib/ai/messages";
import type { AiModel } from "@/lib/ai/types";
import type { AiUsage as Usage } from "@/lib/ai/usage";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { toast } from "@/lib/toast";

import { AiUsage } from "./ai-usage";

export type ConnectionView = { provider: "anthropic"; keyLast4: string; model: string; dailyCap: number | null; connectedByName: string; version: number };

type Props = {
  /** `AI_ENABLED` is on. Off: a notice, and Test, Save and model change are disabled. */
  enabled: boolean;
  connection: ConnectionView | null;
  usage: Usage;
};

/** Provider, key, Test connection; models and Save after a good test. Used to connect and to replace the key. */
function KeyForm({ enabled, version, onDone, onCancel }: { enabled: boolean; version: number; onDone: () => void; onCancel?: () => void }) {
  const [key, setKey] = useState("");
  const [models, setModels] = useState<AiModel[] | null>(null);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const providerId = useId();
  const modelId = useId();

  async function guarded(kind: "test" | "save", run: () => Promise<void>) {
    setBusy(kind);
    setProblem(null);
    try {
      await run();
    } catch {
      setProblem(CONNECTION_ERROR);
    } finally {
      setBusy(null);
    }
  }

  const test = () =>
    guarded("test", async () => {
      const reply = await testAiKeyAction("anthropic", key);
      if (reply.status === "refused") {
        setModels(null);
        return setProblem(reply.message);
      }
      setModels(reply.models);
      setModel(reply.model ?? reply.models[0]?.id ?? "");
    });

  const save = () =>
    guarded("save", async () => {
      const reply = await saveAiConnectionAction({ provider: "anthropic", key, model, expectedVersion: version });
      if (reply.status === "refused") return setProblem(reply.message);
      // The key leaves this form's memory the moment it is saved.
      setKey("");
      setModels(null);
      toast({ tone: "success", title: reply.message });
      onDone();
    });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (models) void save();
        else if (key.trim() && enabled) void test();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label.Root htmlFor={providerId} className="text-sm text-ink">
          Provider
        </Label.Root>
        <select id={providerId} className={FIELD_CLASSES} defaultValue="anthropic">
          <option value="anthropic">{PROVIDER_NAME.anthropic}</option>
        </select>
      </div>
      <KeyField
        value={key}
        onChange={(next) => {
          setKey(next);
          // A changed key is a different key: it has to be tested again.
          setModels(null);
        }}
      />
      {models ? (
        <>
          <p role="status" className="text-sm text-ink-muted">
            Connected. Pick a model.
          </p>
          <div className="flex flex-col gap-1">
            <Label.Root htmlFor={modelId} className="text-sm text-ink">
              Model
            </Label.Root>
            <select id={modelId} value={model} onChange={(event) => setModel(event.target.value)} className={FIELD_CLASSES}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {models ? (
          <Button type="submit" variant="primary" loading={busy === "save"} loadingText="Saving" disabled={!enabled || model === ""}>
            Save
          </Button>
        ) : (
          <Button type="submit" variant="primary" loading={busy === "test"} loadingText="Testing" disabled={!enabled || key.trim() === ""}>
            Test connection
          </Button>
        )}
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={busy !== null} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function KeyField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label.Root htmlFor={id} className="text-sm text-ink">
        API key
      </Label.Root>
      <input id={id} type="password" autoComplete="off" spellCheck={false} autoCapitalize="off" value={value} onChange={(event) => onChange(event.target.value)} className={FIELD_CLASSES} />
    </div>
  );
}

function ModelPicker({ connection, enabled }: { connection: ConnectionView; enabled: boolean }) {
  const { status, save, busy } = useInlineSave();
  const [models, setModels] = useState<AiModel[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const id = useId();

  async function load() {
    setLoading(true);
    setProblem(null);
    try {
      const reply = await listAiModelsAction();
      if (reply.status === "refused") return setProblem(reply.message);
      setModels(reply.models);
    } catch {
      setProblem(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function pick(next: string) {
    setProblem(null);
    const reply = await save(() => changeAiModelAction(next, connection.version));
    if (reply && reply.status !== "saved") setProblem(reply.message);
  }

  return (
    <div className="flex flex-col gap-1">
      <Label.Root htmlFor={id} className="text-sm text-ink">
        Model
      </Label.Root>
      {models ? (
        <select id={id} value={connection.model} disabled={busy} onChange={(event) => void pick(event.target.value)} className={FIELD_CLASSES}>
          {/* A retired model is not in the list: a disabled option holds its place so the select shows it, not the first model. */}
          {models.some((m) => m.id === connection.model) ? null : (
            <option value={connection.model} disabled>
              {modelLabel(connection.model)} (no longer offered)
            </option>
          )}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span id={id} className="text-ink">
            {modelLabel(connection.model)}
          </span>
          <Button variant="secondary" loading={loading} loadingText="Loading" disabled={!enabled} onClick={() => void load()}>
            Change model
          </Button>
        </div>
      )}
      {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
      {status.kind !== "idle" ? <PanelSaveLine status={status} /> : null}
    </div>
  );
}

function DailyLimit({ connection }: { connection: ConnectionView }) {
  const { status, save, busy } = useInlineSave();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const text = draft ?? (connection.dailyCap === null ? "" : String(connection.dailyCap));

  async function commit() {
    if (draft === null) return;
    const trimmed = draft.trim();
    const cap = trimmed === "" ? null : /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (cap !== null && !(cap >= 1 && cap <= 500)) return setProblem("Use a number from 1 to 500, or leave it blank.");
    setProblem(null);
    if (cap === connection.dailyCap) return setDraft(null);
    const reply = await save(() => setAiDailyCapAction(cap, connection.version));
    if (reply && reply.status !== "saved") setProblem(reply.message);
    setDraft(null);
  }

  return (
    <div className="flex flex-col gap-1">
      <Input
        label="Daily limit per person"
        hint={`Requests each person can make in a day, in the store's time zone. Leave blank for no limit.${connection.dailyCap === null ? " With no limit, anyone allowed to use AI can spend this key without bound. A limit such as 20 a day is a common start." : ""}`}
        inputMode="numeric"
        value={text}
        disabled={busy}
        error={problem ?? undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          }
        }}
      />
      {status.kind !== "idle" ? <PanelSaveLine status={status} /> : null}
    </div>
  );
}

export function AiConnectionCard({ enabled, connection, usage }: Props) {
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [removing, setRemoving] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const showUsage = connection !== null || usage.week > 0 || usage.month > 0 || usage.cappedMonth > 0;

  return (
    <Card compact id="ai" className="mb-6 scroll-mt-20" role="region" aria-labelledby="ai-connection-heading">
      <h2 id="ai-connection-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
        <Sparkles aria-hidden="true" strokeWidth={1.75} className="size-5 text-ink-muted" />
        AI connection
      </h2>
      {!enabled ? <p className="mb-3 text-sm text-ink-muted">AI is turned off for the app right now.</p> : null}
      {connection ? (
        <div className="flex flex-col gap-4">
          <p className="text-ink wrap-break-word">
            {PROVIDER_NAME[connection.provider]} · {modelLabel(connection.model)} · key <span className="font-mono">••••{connection.keyLast4}</span> · connected by {connection.connectedByName}
          </p>
          <ModelPicker key={connection.version} connection={connection} enabled={enabled} />
          {replacing ? (
            <KeyForm enabled={enabled} version={connection.version} onDone={() => setReplacing(false)} onCancel={() => setReplacing(false)} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setReplacing(true)}>
                Replace key
              </Button>
              <Button
                variant="secondary"
                onClick={(event) => {
                  setOpener(event.currentTarget);
                  setRemoving(true);
                }}
              >
                Remove AI connection
              </Button>
            </div>
          )}
          <DailyLimit key={connection.version} connection={connection} />
        </div>
      ) : (
        <KeyForm enabled={enabled} version={0} onDone={() => undefined} />
      )}
      {showUsage ? <AiUsage usage={usage} /> : null}
      {removing && connection ? (
        <ActionDialog
          title="Remove the AI connection?"
          description="AI buttons stop working until someone connects again. Usage history stays."
          confirm="Remove"
          loadingText="Removing"
          danger
          opener={opener}
          onClose={() => setRemoving(false)}
          run={async () => {
            const reply = await removeAiConnectionAction(connection.version);
            return reply.status === "saved" ? null : reply.message;
          }}
        />
      ) : null}
    </Card>
  );
}
