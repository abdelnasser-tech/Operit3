import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { MemoryInitializationInspection, MemoryInitializationRepairRequest } from "./storage/initialization";

interface RecoveryUiState {
  failure: string;
  inspection: MemoryInitializationInspection | null;
  busy: boolean;
  confirmed: boolean;
}

/** Offers explicit recovery inside the management screen without requiring the broken domain service. */
export function initializationRecoveryUi(ctx: ComposeDslContext, onRecovered: () => void): {
  panel: ComposeNode | null;
  reportFailure: (failure: unknown) => void;
} {
  const [state, setState] = ctx.useState<RecoveryUiState>("initialization-recovery", { failure: "", inspection: null, busy: false, confirmed: false });
  const live = ctx.useRef("initialization-recovery-live", state); live.current = state;
  /** Updates the live action guard before scheduling a new Compose render. */
  function update(patch: Partial<RecoveryUiState>): void {
    live.current = { ...live.current, ...patch }; setState(live.current);
  }
  /** Displays the original failure instead of leaving recovery hidden behind a failed WebView bootstrap. */
  function reportFailure(failure: unknown): void {
    update({ failure: String(failure), inspection: null, confirmed: false });
  }
  /** Inspects actual records or executes only an expressly confirmed recovery request. */
  async function run(repair: boolean): Promise<void> {
    if (live.current.busy) return;
    const inspection = live.current.inspection;
    let request: MemoryInitializationRepairRequest = { action: "inspect" };
    if (repair) {
      if (!live.current.confirmed) throw new Error("Please confirm the repair instructions first.");
      if (inspection?.status === "repairable") request = { action: "repair" };
      else throw new Error("Please inspect the initialization data first.");
    }
    update({ busy: true, confirmed: false });
    try {
      const result = await ToolPkg.ipc.call<MemoryInitializationRepairRequest, MemoryInitializationInspection>("memory.initialization", request, { targetRuntime: "main" });
      if (repair) {
        if (result.status !== "ready") throw new Error("Initialization repair did not complete.");
        update({ failure: "", inspection: null });
        onRecovered();
      } else update({ inspection: result });
    } catch (failure) { update({ failure: String(failure) }); }
    finally { update({ busy: false }); }
  }
  if (state.failure === "") return { panel: null, reportFailure };
  const inspection = state.inspection;
  const repairable = inspection?.status === "repairable";
  const lines: ComposeNode[] = [
    ctx.UI.Text({ text: "Memory initialization incomplete", style: "titleLarge" }),
    ctx.UI.Text({ text: state.failure, style: "bodyMedium" }),
    ctx.UI.TextButton({ key: "initialization-inspect", text: state.busy ? "Processing…" : "Inspect initialization data", enabled: !state.busy, onClick: () => run(false) }),
  ];
  if (inspection?.status === "ready") lines.push(ctx.UI.Text({ text: "Initialization metadata already exists. The current error is not missing first-install information, so no existing data will be changed." }));
  if (inspection?.status === "repairable") lines.push(
    ctx.UI.Text({ text: "Detected an interrupted first install. Only the missing initialization info will be added. Existing memory settings and files stay unchanged; missing global memory toggles and recall settings use their initial values." }),
  );
  if (repairable) lines.push(
    ctx.UI.Row({ spacing: 8, verticalAlignment: "center" }, [
      ctx.UI.Checkbox({ key: "initialization-confirm", checked: state.confirmed, enabled: !state.busy, onCheckedChange: checked => update({ confirmed: checked }) }),
      ctx.UI.Text({ text: "I have checked the memory above and confirm repairing initialization as described", weight: 1 }),
    ]),
    ctx.UI.Button({ key: "initialization-repair", text: "Repair initialization", enabled: state.confirmed && !state.busy, onClick: () => run(true) }),
  );
  return { panel: ctx.UI.Column({ key: "initialization-recovery-panel", fillMaxSize: true, padding: 20, spacing: 16 }, lines), reportFailure };
}
