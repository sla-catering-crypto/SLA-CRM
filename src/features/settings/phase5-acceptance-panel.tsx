"use client";

import { useMemo, useState, useTransition } from "react";
import { Button, Checkbox, InlineNotification, Tag } from "@carbon/react";
import {
  activatePhase5Posting,
  approvePhase5Acceptance,
  runPhase5AcceptanceTests,
  verifyPhase5PostActivation,
} from "./phase5-acceptance-actions";

type StageResult = { status?: string; [key: string]: unknown };
type AcceptanceRun = {
  id: string;
  created_at?: string;
  structural_pass?: boolean;
  booking_pass?: boolean;
  wage_pass?: boolean;
  finance_pass?: boolean;
  rollback_confirmed?: boolean;
  details?: Record<string, unknown>;
  owner_approved_by?: string | null;
  owner_approved_at?: string | null;
  posting_activated_by?: string | null;
  posting_activated_at?: string | null;
  post_activation_pass?: boolean;
};
type AcceptanceStatus = {
  latest_run?: AcceptanceRun | null;
  phase4_enabled?: boolean;
  phase5_enabled?: boolean;
  business_policy_verified?: boolean;
  database_ready?: boolean;
};

function asStatus(value: unknown): AcceptanceStatus | null {
  if (!value || typeof value !== "object") return null;
  return value as AcceptanceStatus;
}

function stageFrom(run: AcceptanceRun | null, key: string): StageResult | null {
  const value = run?.details?.[key];
  return value && typeof value === "object" ? value as StageResult : null;
}

function stageLabel(stage: StageResult | null) {
  if (!stage) return "Not run";
  if (stage.status === "passed") return "Passed";
  if (stage.status === "failed") return "Failed";
  return "Not run";
}

function StageDetails({ title, stage }: { title: string; stage: StageResult | null }) {
  return <li className="phase5-acceptance__stage">
    <div><strong>{title}</strong><Tag type={stage?.status === "passed" ? "green" : stage?.status === "failed" ? "red" : "gray"}>{stageLabel(stage)}</Tag></div>
    {stage ? <ul>{Object.entries(stage).filter(([key]) => key !== "status").map(([key, value]) =>
      <li key={key}><span>{key.replaceAll("_", " ")}</span><span>{typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : JSON.stringify(value)}</span></li>
    )}</ul> : null}
  </li>;
}

export function Phase5AcceptancePanel({ initialStatus, unavailableMessage }: {
  initialStatus: unknown;
  unavailableMessage?: string | null;
}) {
  const [status, setStatus] = useState<AcceptanceStatus | null>(() => asStatus(initialStatus));
  const [ownerAcknowledged, setOwnerAcknowledged] = useState(false);
  const [activationAcknowledged, setActivationAcknowledged] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const run = status?.latest_run ?? null;
  const stages = useMemo(() => [
    ["Database readiness", stageFrom(run, "stage_a")],
    ["Booking acceptance", stageFrom(run, "stage_b")],
    ["Staff wage acceptance", stageFrom(run, "stage_c")],
    ["Finance acceptance", stageFrom(run, "stage_d")],
  ] as const, [run]);

  const perform = (operation: () => Promise<{ ok: boolean; message: string; acceptance?: unknown }>) => {
    startTransition(async () => {
      try {
        const result = await operation();
        setFeedback({ kind: result.ok ? "success" : "error", message: result.message });
        if (result.acceptance) setStatus(asStatus(result.acceptance));
        if (result.ok) {
          setOwnerAcknowledged(false);
          setActivationAcknowledged(false);
        }
      } catch {
        setFeedback({ kind: "error", message: "The acceptance request did not complete. Refresh the page and review hosted status before retrying." });
      }
    });
  };

  const allPassed = !!run?.structural_pass && !!run.booking_pass && !!run.wage_pass && !!run.finance_pass && !!run.rollback_confirmed;
  const canApprove = allPassed && !run?.owner_approved_at;
  const canActivate = allPassed && !!run?.owner_approved_at && !run?.posting_activated_at && status?.phase5_enabled !== true;

  return <section className="phase5-acceptance" aria-labelledby="phase5-acceptance-title">
    <div className="phase5-acceptance__heading">
      <div>
        <h2 id="phase5-acceptance-title">Phase 5 posting acceptance</h2>
        <p>Run real business RPCs with synthetic data inside a rollback-only database subtransaction. The live posting gate stays unchanged until the accepted result is approved.</p>
      </div>
      <Tag type={status?.phase5_enabled ? "green" : "warm-gray"}>{status?.phase5_enabled ? "Posting enabled" : "Posting locked"}</Tag>
    </div>

    {unavailableMessage ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Acceptance workflow unavailable" subtitle={unavailableMessage} /> : null}
    {feedback ? <InlineNotification kind={feedback.kind === "success" ? "success" : "error"} lowContrast hideCloseButton title={feedback.kind === "success" ? "Acceptance workflow updated" : "Acceptance workflow needs attention"} subtitle={feedback.message} /> : null}

    <dl className="phase5-acceptance__summary">
      <div><dt>Database readiness</dt><dd>{status?.database_ready ? "Ready" : "Unavailable"}</dd></div>
      <div><dt>Business policy</dt><dd>{status?.business_policy_verified ? "Verified" : "Not verified"}</dd></div>
      <div><dt>Phase 4 gate</dt><dd>{status?.phase4_enabled ? "Enabled" : "Disabled"}</dd></div>
      <div><dt>Phase 5 gate</dt><dd>{status?.phase5_enabled ? "Enabled" : "Disabled"}</dd></div>
      <div><dt>Owner approval</dt><dd>{run?.owner_approved_at ? "Approved" : "Pending"}</dd></div>
      <div><dt>Post-activation check</dt><dd>{run?.post_activation_pass === true ? "Passed" : run?.posting_activated_at ? "Failed" : "Pending"}</dd></div>
    </dl>

    <div className="phase5-acceptance__actions">
      <Button kind="primary" disabled={isPending || !status?.database_ready || status.phase5_enabled === true} onClick={() => perform(runPhase5AcceptanceTests)}>
        {isPending ? "Working…" : "Run synthetic acceptance tests"}
      </Button>
      {run?.id ? <p>Latest run <code>{run.id}</code>{run.created_at ? ` · ${new Date(run.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : ""}</p> : <p>No acceptance run has been recorded.</p>}
    </div>

    <ol className="phase5-acceptance__stages">
      {stages.map(([title, stage]) => <StageDetails key={title} title={title} stage={stage} />)}
      <li className="phase5-acceptance__stage"><div><strong>Rollback verification</strong><Tag type={run?.rollback_confirmed ? "green" : "gray"}>{run?.rollback_confirmed ? "Passed" : "Not passed"}</Tag></div></li>
    </ol>

    {run?.details?.failure && typeof run.details.failure === "object" ? <InlineNotification kind="error" lowContrast hideCloseButton title="Acceptance test failed" subtitle={String((run.details.failure as Record<string, unknown>).message ?? "Review the reported stage and run the acceptance suite again after fixing the issue.")} /> : null}

    <div className="phase5-acceptance__approval">
      <h3>Owner approval</h3>
      <p>Approve only after reviewing all passing synthetic results above. This does not enable posting.</p>
      <Checkbox id="phase5-owner-ack" labelText="I reviewed and approve this passing Phase 5 acceptance run." checked={ownerAcknowledged} onChange={(_, data) => setOwnerAcknowledged(data.checked)} />
      <Button kind="secondary" disabled={isPending || !canApprove || !ownerAcknowledged || !run?.id} onClick={() => run?.id && perform(() => approvePhase5Acceptance(run.id, true))}>
        Approve acceptance
      </Button>
    </div>

    <div className="phase5-acceptance__approval">
      <h3>Production posting activation</h3>
      <p>Enabling this gate allows the owner to create real financial postings. The activation is recorded with the owner identity in the audit log.</p>
      <Checkbox id="phase5-activation-ack" labelText="I explicitly authorize enabling Phase 5 financial posting for this hosted project." checked={activationAcknowledged} onChange={(_, data) => setActivationAcknowledged(data.checked)} />
      <Button kind="danger" disabled={isPending || !canActivate || !activationAcknowledged || !run?.id} onClick={() => run?.id && perform(() => activatePhase5Posting(run.id, true))}>
        Activate Phase 5 posting
      </Button>
    </div>

    {run?.posting_activated_at ? <div className="phase5-acceptance__approval">
      <h3>Post-activation verification</h3>
      <p>Confirm that the hosted readiness RPC, private bill bucket, and activated posting gate agree.</p>
      <Button kind="tertiary" disabled={isPending || !run.id} onClick={() => perform(() => verifyPhase5PostActivation(run.id))}>Verify post-activation readiness</Button>
    </div> : null}
  </section>;
}
