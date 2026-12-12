/** Provides deterministic memory-domain records exclusively for isolated tests. */
export function fixture() {
  const snapshot = {
    memoryOwnerKeys: ["shared:global", "shared:shared-main"],
    memoryPreferences: { userDescriptionEnabled: true, autoUpdateEnabled: true },
    memoryRecall: { enabled: true, limit: 3, allowRepeated: false },
    stores: [
      { id: "global", name: "Memory", createdAt: 1, updatedAt: 1 },
      { id: "shared-main", name: "Shared memory", createdAt: 2, updatedAt: 3 },
    ],
  };
  const items = [
    { id: "1", uuid: "memory-one", title: "Quiet travel", content: "Prefers walking to explore cities, avoiding crowded sights.", contentType: "text/plain", source: "manual", folderPath: "Preferences", tags: [{ id: "1", name: "Travel" }], credibility: 0.9, importance: 0.8, documentPath: null, isDocumentNode: false, chunkIndexFilePath: null, createdAt: 1, updatedAt: 2, lastAccessedAt: 3, properties: [{ id: "1", key: "fixture", value: "preserved" }] },
    { id: "2", uuid: "memory-two", title: "Food preference", content: "Likes light food.", contentType: "text/plain", source: "manual", folderPath: "Preferences", tags: [], credibility: 0.8, importance: 0.6, documentPath: null, isDocumentNode: false, chunkIndexFilePath: null, createdAt: 1, updatedAt: 2, lastAccessedAt: 3, properties: [{ id: "1", key: "fixture", value: "preserved" }] },
    { id: "3", uuid: "memory-three", title: "Next trip", content: "Plans to find hiking routes.", contentType: "text/plain", source: "manual", folderPath: "Plans", tags: [], credibility: 0.8, importance: 0.7, documentPath: null, isDocumentNode: false, chunkIndexFilePath: null, createdAt: 1, updatedAt: 2, lastAccessedAt: 3, properties: [{ id: "1", key: "fixture", value: "preserved" }] },
  ];
  const graph = { items, graph: { nodes: items.map(
    /** Converts fixture memories into the declared plugin graph node shape, not a production data source. */
    item => ({ id: item.uuid, label: item.title, color: 0, metadata: {} }),
  ), edges: [{ id: "1", sourceId: "memory-one", targetId: "memory-three", label: "influences", weight: 0.8, metadata: { description: "Original relationship description that must be preserved" }, isCrossFolderLink: true }] } };
  const theme = { brightness: "light", colors: { background: "#00000000", primary: "#6750a4ff", onPrimary: "#ffffffff", primaryContainer: "#eaddffff", onPrimaryContainer: "#21005dff", onSurface: "#1d1b20ff", onSurfaceVariant: "#49454fff", surface: "#fffaffff", surfaceContainer: "#f3edf7ff", surfaceContainerHigh: "#ece6f0ff", surfaceContainerHighest: "#e6e0e9ff", outline: "#79747eff", outlineVariant: "#cac4d0ff", error: "#b3261eff" } };
  const links = [{ id: "1", sourceMemoryId: "1", targetMemoryId: "3", type_: "influences", weight: 0.8, description: "Original relationship description that must be preserved" }];
  const settings = { cloudEmbeddingBatchSize: 20, rebuildWindowMessageCount: 32, autoSaveIntervalMinutes: 15, nextAutoSaveRunAtMs: 12345, memoryExtractionCustomRules: "Test extraction rules", profileAutoUpdateEnabled: true, profileAutoUpdateLocked: false, cloudEmbeddingEnabled: true, cloudEmbeddingEndpoint: "https://fixture.invalid/embeddings", cloudEmbeddingApiKey: "fixture-embedding-key", cloudEmbeddingModel: "fixture-embedding" };
  const searchConfig = { scoreMode: "BALANCED", keywordWeight: 0.4, tagWeight: 0.2, vectorWeight: 0.3, edgeWeight: 0.1 };
  return { snapshot, graph, theme, links, settings, searchConfig };
}
