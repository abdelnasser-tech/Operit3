import schema from "./meta-schema.json";
import type { Storage } from "../../../../../types/v201/storage";
import type { Card } from "../model";
import { readCharacter } from "../drafts";
import { assertObject, requireId } from "../validation";
import { CharacterStorage, configurationNames, recordPrefix } from "./preferences";
import { equal, storedValue } from "./records";
import { createInitialState } from "./state";

interface InitializationPlan {
  version: 1;
  card: Card;
}

export interface InitializationRecoverySource {
  card: Card;
}

export type InitializationInspection =
  | { status: "ready" }
  | { status: "planned"; cardName: string }
  | { status: "repairable"; source: InitializationRecoverySource };

export type InitializationRecoveryRequest =
  | { action: "inspect" }
  | { action: "repair"; source: InitializationRecoverySource }
  | { action: "resume" };

/** Builds explicitly approved intent from an existing card. */
function recoveryPlan(source: InitializationRecoverySource): InitializationPlan {
  const plan = createPlan();
  plan.card = source.card;
  assertPlan(plan);
  return plan;
}

/** Reads only the supported interrupted-first-install shape without matching default template content. */
async function recoverySource(storage: CharacterStorage): Promise<InitializationRecoverySource> {
  const entries = (await storage.configuration.cards.data()).entries();
  if (entries.length !== 1 || !entries[0][0].startsWith(recordPrefix))
    throw new Error("This repair only handles an interrupted first install and needs exactly one character card to keep; it will not clear or take over any other data.");
  const [key, value] = entries[0];
  const card = readCharacter(value, key.slice(recordPrefix.length));
  if (key !== recordPrefix + card.id || !equal(card, value)) throw new Error("Character card format is incomplete and cannot be used as the first-initialization repair source.");
  const source = { card };
  await validateRecords(storage, recoveryPlan(source));
  return source;
}

/** Inspects failed initialization independently of the unavailable service without migrating records. */
export async function inspectCharacterInitialization(): Promise<InitializationInspection> {
  const storage = await CharacterStorage.openForRecovery();
  try {
    const metadata = await storage.metadata.data();
    if (metadata.contains("state")) return { status: "ready" };
    const pending = metadata.get("initialization");
    if (pending !== undefined) {
      assertPlan(pending);
      return { status: "planned", cardName: pending.card.name };
    }
    return { status: "repairable", source: await recoverySource(storage) };
  } finally { await storage.close(); }
}

/** Records approved recovery only while the inspected card remains unchanged. */
export async function repairCharacterInitialization(expected: InitializationRecoverySource): Promise<void> {
  const storage = await CharacterStorage.openForRecovery();
  try {
    storage.metadata.withSchema(schema.version, schema.steps as Storage.MigrationRule[][]);
    const source = await recoverySource(storage);
    if (!equal(source, expected)) throw new Error("The data changed after inspection; please inspect again before confirming the repair.");
    const plan = recoveryPlan(source);
    await storage.metadata.edit(preferences => {
      if (preferences.contains("state") || preferences.contains("initialization"))
        throw new Error("Initialization status changed; please inspect again.");
      preferences.set("initialization", storedValue(plan));
    });
    await initializeCharacterStorage(storage);
  } finally { await storage.close(); }
}

/** Fixes the complete installation payload before creating any business records. */
function createPlan(): InitializationPlan {
  const state = createInitialState(Date.now());
  return { version: 1, card: state.cards[0] };
}

/** Rejects invalid plans without consulting the current default character template. */
function assertPlan(value: unknown): asserts value is InitializationPlan {
  assertObject(value, "character initialization plan");
  if (value.version !== 1) throw new Error("Unsupported character initialization plan");
  assertObject(value.card, "initial character");
  if (!equal(readCharacter(value.card, requireId(value.card.id, "initial character id")), value.card))
    throw new Error("Invalid character initialization card");
}

/** Requires an empty store or the exact records authorized by a durable installation plan. */
async function validateRecords(storage: CharacterStorage, plan: InitializationPlan | undefined): Promise<void> {
  const configuration = await storage.data();
  for (const name of configurationNames) {
    const entries = configuration[name].entries();
    if (entries.length === 0) continue;
    if (plan === undefined || name !== "cards" || entries.length !== 1
      || entries[0][0] !== recordPrefix + plan.card.id || !equal(entries[0][1], plan.card))
      throw new Error("Character initialization found unplanned configuration: " + name);
  }
}

/** Executes only persisted installation intent and atomically publishes its completion marker. */
export async function initializeCharacterStorage(storage: CharacterStorage): Promise<void> {
  const metadata = await storage.metadata.data();
  if (metadata.contains("state")) {
    if (metadata.contains("initialization")) throw new Error("Character initialization plan remains beside completed metadata");
    return;
  }
  let persisted = metadata.get<Storage.Value>("initialization");
  if (persisted === undefined) {
    await validateRecords(storage, undefined);
    const plan = createPlan();
    await storage.metadata.edit(preferences => {
      if (preferences.contains("state") || preferences.contains("initialization"))
        throw new Error("Character initialization changed concurrently");
      preferences.set("initialization", storedValue(plan));
    });
    persisted = storedValue(plan);
  }
  assertPlan(persisted);
  const plan = persisted;
  await validateRecords(storage, plan);
  await storage.configuration.cards.edit(preferences => {
    const entries = preferences.entries();
    if (entries.length === 1 && entries[0][0] === recordPrefix + plan.card.id && equal(entries[0][1], plan.card)) return;
    if (entries.length !== 0) throw new Error("Character initialization card changed concurrently");
    preferences.set(recordPrefix + plan.card.id, storedValue(plan.card));
  });
  await validateRecords(storage, plan);
  await storage.metadata.edit(preferences => {
    if (preferences.contains("state") || !equal(preferences.get("initialization"), plan))
      throw new Error("Character initialization changed concurrently");
    preferences.set("state", { version: 1, active: { CharacterCard: { id: plan.card.id } } });
    preferences.remove("initialization");
  });
}
