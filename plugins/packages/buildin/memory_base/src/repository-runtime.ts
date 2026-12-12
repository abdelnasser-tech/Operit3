import { DatabaseMemoryBaseRepository } from "./storage/database";
import { repairMemoryInitialization } from "./storage/initialization";
import { traceMemoryLoad } from "./diagnostics";
import { connectParticipantSource, participantSource, createCharacterCardsParticipantSource } from "./participant-source";

let repository: Promise<DatabaseMemoryBaseRepository> | undefined;

/** Connects the character side lazily when the tools runtime evaluates this module without main.ts having run. */
function connectedParticipants() {
  if (participantSource() === null) connectParticipantSource(createCharacterCardsParticipantSource());
  return participantSource();
}

/** Owns migration, first-install initialization and all handles for this main runtime. */
export function getRepository(): Promise<DatabaseMemoryBaseRepository> {
  return repository ??= Promise.resolve().then(() => traceMemoryLoad(1, "repository.open", () => DatabaseMemoryBaseRepository.open(connectedParticipants())));
}

/** Serializes explicit repair with the failed opener so requests share the recovered owner. */
export async function recoverRepository(): Promise<DatabaseMemoryBaseRepository> {
  const previous = repository;
  if (previous !== undefined) {
    let failed = false;
    try { await previous; } catch { failed = true; }
    if (!failed) throw new Error("The memory service is already running normally; no initialization repair is needed.");
  }
  if (repository !== previous) throw new Error("An initialization or repair request is already running.");
  repository = Promise.resolve().then(async () => {
    await repairMemoryInitialization();
    return DatabaseMemoryBaseRepository.open(connectedParticipants());
  });
  return repository;
}
