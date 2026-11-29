"use server";

import { revalidatePath } from "next/cache";
import { actionOrg, actionUser } from "@/lib/auth/guards";
import { parseInput, runAction } from "@/lib/actions";
import { enforceRateLimit } from "@/lib/rate-limit";
import { assistantQuestionSchema, demandObservationSchema, runForecastSchema, uuid, wasteLogSchema } from "@/lib/validation";
import { askAssistant } from "@/services/assistant";
import { addObservation, deleteDataset, loadSyntheticDemo, removeSyntheticData } from "@/services/demand";
import { runForecast } from "@/services/forecasting";
import { markNotificationsRead } from "@/services/notifications";
import { createWasteLog, deleteWasteLog, updateWasteLog, wasteLogHistory } from "@/services/waste";

// --- Waste logs -------------------------------------------------------------
export async function createWasteLogAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await enforceRateLimit("mutation", ctx.user.id);
    const id = await createWasteLog(ctx, parseInput(wasteLogSchema, raw));
    revalidatePath("/app/business/waste-logs");
    return { id };
  }, "Waste recorded.");
}

export async function updateWasteLogAction(id: string, raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await updateWasteLog(ctx, parseInput(uuid, id), parseInput(wasteLogSchema, raw));
    revalidatePath("/app/business/waste-logs");
    return null;
  }, "Waste log updated. The previous values are kept in the audit trail.");
}

export async function deleteWasteLogAction(id: string) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await deleteWasteLog(ctx, parseInput(uuid, id));
    revalidatePath("/app/business/waste-logs");
    return null;
  }, "Waste log deleted. The deletion is recorded in the audit trail.");
}

export async function wasteLogHistoryAction(id: string) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    return wasteLogHistory(ctx, parseInput(uuid, id));
  });
}

// --- Demand data & forecasting ---------------------------------------------
export async function addObservationAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await addObservation(ctx, parseInput(demandObservationSchema, raw));
    revalidatePath("/app/business/forecasts");
    return null;
  }, "Observation saved.");
}

export async function loadSyntheticDemoAction() {
  const result = await runAction(async () => {
    const ctx = await actionOrg("business");
    await enforceRateLimit("forecast", ctx.user.id);
    const loaded = await loadSyntheticDemo(ctx);
    revalidatePath("/app/business/forecasts");
    return loaded;
  }, "Synthetic demo dataset loaded. It is labelled as synthetic everywhere it is used.");
  if (result.ok && result.data.skipped > 0) {
    result.message =
      `Synthetic demo dataset loaded (${result.data.rows} rows). ${result.data.skipped} synthetic day(s) were skipped ` +
      "because you already have real observations for the same menu item and date; real data is never overwritten.";
  }
  return result;
}

export async function removeSyntheticDataAction() {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await removeSyntheticData(ctx);
    revalidatePath("/app/business/forecasts");
    return null;
  }, "Synthetic demo data removed.");
}

export async function deleteDatasetAction(id: string) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await deleteDataset(ctx, parseInput(uuid, id));
    revalidatePath("/app/business/forecasts");
    return null;
  }, "Dataset and its observations deleted.");
}

export async function runForecastAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await enforceRateLimit("forecast", ctx.user.id);
    const input = parseInput(runForecastSchema, raw);
    const result = await runForecast(ctx, input);
    revalidatePath("/app/business/forecasts");
    revalidatePath("/app/business/overview");
    return result;
  });
}

// --- Notifications -----------------------------------------------------------
export async function markNotificationsReadAction(ids: string[] | "all") {
  return runAction(async () => {
    const ctx = await actionUser();
    const parsed = ids === "all" ? "all" : ids.slice(0, 200).map((i) => parseInput(uuid, i));
    await markNotificationsRead(ctx.user.id, parsed);
    revalidatePath("/app", "layout");
    return null;
  });
}

// --- AI Analyst --------------------------------------------------------------
export async function askAssistantAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    await enforceRateLimit("assistant", ctx.user.id);
    const { question } = parseInput(assistantQuestionSchema, raw);
    return askAssistant(ctx, question);
  });
}
