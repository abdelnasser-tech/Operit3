import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { Definition } from "./model";
import { renderManagement } from "./ui-management";

/** Routes the native character management screen without constructing a WebView. Memory screens live in Memory Base. */
export function renderScreen(ctx: ComposeDslContext, _definition: Definition): ComposeNode {
  return renderManagement(ctx);
}
