/**
 * Display metadata for chat tools.
 *
 * Shared by the server (tool definitions) and the client (rendering), because
 * the UI should describe a tool in the user's language ("Searching your vault")
 * rather than echo `search_bookmarks`.
 */

export const TOOL_VERBS: Record<string, string> = {
  search_bookmarks: "Searching your vault",
  list_taxonomy: "Reading folders and tags",
  file_bookmarks: "Filing bookmarks",
  tag_bookmarks: "Tagging bookmarks",
  create_folder: "Creating a folder",
  start_organization: "Starting a background job",
  job_status: "Checking job progress",
};

export function toolVerb(name: string): string {
  return TOOL_VERBS[name] ?? `Running ${name}`;
}
