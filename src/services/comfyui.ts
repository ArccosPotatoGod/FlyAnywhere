import axios from 'axios';
import type { WorkflowInfo, ComponentInfo, LatentSettings } from '../types';
import { useSessionStore } from '../store/sessionStore';

// ===== Queue state types =====
interface QueueState {
  queue_running: { prompt_id: string }[][];
  queue_pending: { prompt_id: string }[][];
}

// ===== REST API =====

function getBaseUrl(): string {
  const { config } = useSessionStore.getState();
  return `http://${config.serverHost}:${config.serverPort}`;
}

export async function fetchWorkflows(): Promise<WorkflowInfo[]> {
  const base = getBaseUrl();
  try {
    // Fetch workflow file list
    const { data } = await axios.get(`${base}/api/userdata`, {
      params: { dir: 'workflows', full_info: 'true' },
    });
    const files = data as { path: string; size: number }[];

    return files.map((f) => ({
      id: f.path,
      name: f.path.replace('.json', ''),
      nodeCount: 0, // populated when workflow is selected
      size: f.size,
      rawJson: null, // lazy-loaded
    }));
  } catch {
    return [];
  }
}

/// Fetch the full content of a workflow file, always returned as API format
export async function fetchWorkflowContent(filename: string): Promise<Record<string, unknown>> {
  const base = getBaseUrl();
  const encodedPath = encodeURIComponent(`workflows/${filename}`);
  const { data } = await axios.get(`${base}/api/userdata/${encodedPath}`);
  // /api/userdata returns saved format → convert to API format
  const apiFormat = await convertToApiFormat(data as Record<string, unknown>);
  return { workflow: apiFormat, nodeCount: Object.keys(apiFormat).length };
}

export async function postPrompt(workflow: Record<string, unknown>): Promise<string> {
  console.log('[postPrompt]', JSON.stringify(workflow));
  const { data } = await axios.post(`${getBaseUrl()}/prompt`, {
    prompt: workflow,
    client_id: 'fly_anytime',
  });
  return data.prompt_id as string;
}

/// Fetch execution result images from /history when WS executed event is missing
export async function fetchHistoryImages(promptId: string): Promise<{ filename: string; subfolder: string; type: string }[]> {
  try {
    const { data } = await axios.get(`${getBaseUrl()}/history/${promptId}`);
    const entry = data[promptId] as Record<string, unknown> | undefined;
    if (!entry?.outputs) return [];
    const outputs = entry.outputs as Record<string, Record<string, unknown>>;
    const images: { filename: string; subfolder: string; type: string }[] = [];
    for (const [, nodeOutput] of Object.entries(outputs)) {
      const imgs = nodeOutput.images as { filename: string; subfolder: string; type: string }[] | undefined;
      if (imgs) images.push(...imgs);
    }
    return images;
  } catch { return []; }
}

export function getImageUrl(filename: string, subfolder?: string, type?: string): string {
  const params = new URLSearchParams({
    filename,
    subfolder: subfolder ?? '',
    type: type ?? 'output',
  });
  return `${getBaseUrl()}/view?${params.toString()}`;
}

/// Cancel (delete) a single task from the ComfyUI server queue.
export async function cancelTask(promptId: string): Promise<void> {
  try {
    await axios.post(`${getBaseUrl()}/queue`, { delete: [promptId] });
  } catch { /* ignore network errors */ }
}

/// Interrupt the currently executing task on ComfyUI.
/// Use when cancelling a task that is already in the 'loading' state.
export async function interruptExecution(): Promise<void> {
  try {
    await axios.post(`${getBaseUrl()}/interrupt`);
  } catch { /* ignore network errors */ }
}

/// Fetch current queue state from ComfyUI.
/// /queue returns tuples: [[number, prompt_id, ...], ...] — prompt_id is at index 1.
export async function fetchQueueState(): Promise<QueueState> {
  try {
    const { data } = await axios.get(`${getBaseUrl()}/queue`);
    // Parse tuple arrays: each entry is [taskNumber, promptId, outputs, extraData]
    const parseTuples = (tuples: unknown[]): { prompt_id: string }[][] =>
      tuples.map((entry) => {
        const arr = entry as unknown[];
        return [{ prompt_id: typeof arr[1] === 'string' ? arr[1] : '' }];
      });
    return {
      queue_running: parseTuples((data.queue_running ?? []) as unknown[]),
      queue_pending: parseTuples((data.queue_pending ?? []) as unknown[]),
    };
  } catch {
    return { queue_running: [], queue_pending: [] };
  }
}

// ===== Component Parsing (API format only) =====

/// Filter component by blacklist/whitelist
/// - Match any blacklist → excluded
/// - Otherwise, match any whitelist → included (empty whitelist = all pass)
function componentPassesFilter(title: string, blacklist: string[], whitelist: string[]): boolean {
  for (const pattern of blacklist) {
    try {
      if (new RegExp(pattern).test(title)) return false;
    } catch { /* invalid regex, skip */ }
  }
  if (whitelist.length === 0) return true;
  for (const pattern of whitelist) {
    try {
      if (new RegExp(pattern).test(title)) return true;
    } catch { /* skip */ }
  }
  return false;
}

/// API format: { "nodeId": { class_type, inputs: { name: value|link }, _meta: { title } } }
export function parseFillableComponents(
  workflow: Record<string, unknown>,
  blacklist: string[],
  whitelist: string[],
): ComponentInfo[] {
  const raw = (workflow.workflow ?? workflow) as Record<string, unknown>;
  const components: ComponentInfo[] = [];

  const skipTypes = new Set(['Note', 'MarkdownNote', 'PrimitiveNode', 'Reroute']);

  for (const [key, nodeData] of Object.entries(raw)) {
    const node = nodeData as Record<string, unknown>;
    const classType = node.class_type as string | undefined;
    if (!classType || skipTypes.has(classType)) continue;

    const meta = node._meta as Record<string, unknown> | undefined;
    const title = (meta?.title as string) || classType;

    // Collect string inputs
    const textInputs: string[] = [];
    const inputs = node.inputs as Record<string, unknown> | undefined;
    if (inputs) {
      for (const v of Object.values(inputs)) {
        if (typeof v === 'string') textInputs.push(v);
      }
    }

    if (textInputs.length > 0 && componentPassesFilter(title, blacklist, whitelist)) {
      components.push({ id: key, title, type: classType, widgetValues: textInputs });
    }
  }
  return components;
}

/// API format: directly usable — modify target node's text input AND handle KSampler seed.
/// Returns { workflow, newSeed } so caller can persist the seed for next round.
export function buildPrompt(
  workflow: Record<string, unknown>,
  componentId: string,
  promptText: string,
  seedBehavior?: 'fixed' | 'random' | 'increment' | 'decrement',
  lastSeed?: number,
  seedBlacklist?: string[],
  latent?: LatentSettings,
): { workflow: Record<string, unknown>; newSeed: number } {
  const raw = (workflow.workflow ?? workflow) as Record<string, unknown>;
  const wf = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;

  // 1. Inject prompt text into target node
  const node = wf[componentId] as Record<string, unknown> | undefined;
  if (node) {
    const inputs = node.inputs as Record<string, unknown>;
    for (const key of Object.keys(inputs)) {
      if (typeof inputs[key] === 'string') { inputs[key] = promptText; break; }
    }
  }

  // 2. Replace seed on ALL nodes that have a seed input (unless blacklisted)
  let newSeed = lastSeed ?? 0;
  const blacklist = new Set(seedBlacklist ?? []);
  for (const [, nodeData] of Object.entries(wf)) {
    const n = nodeData as Record<string, unknown>;
    if (blacklist.has(n.class_type as string)) continue;
    const inputs = n.inputs as Record<string, unknown>;
    if (inputs.seed === undefined) continue;

    const currentSeed = typeof inputs.seed === 'number' ? inputs.seed : 0;
    // prefer lastSeed if available (tracks what we actually sent), fallback to workflow value
    const base = (lastSeed !== undefined) ? lastSeed : currentSeed;

    switch (seedBehavior) {
      case 'fixed':
        newSeed = base;
        break;
      case 'increment':
        newSeed = base + 1;
        break;
      case 'decrement':
        newSeed = Math.max(0, base - 1);
        break;
      case 'random':
      default:
        newSeed = Math.floor(Math.random() * 1000000000000000);
        break;
    }
    inputs.seed = newSeed;
  }

  // 3. Inject latent settings (width / height / batch_size) into EmptyLatentImage nodes
  if (latent) {
    for (const [, nodeData] of Object.entries(wf)) {
      const n = nodeData as Record<string, unknown>;
      const inputs = n.inputs as Record<string, unknown> | undefined;
      if (!inputs) continue;
      // Only modify nodes that already have all three latent keys
      if (inputs.width !== undefined && inputs.height !== undefined && inputs.batch_size !== undefined) {
        inputs.width = latent.width;
        inputs.height = latent.height;
        inputs.batch_size = latent.batch_size;
      }
    }
  }

  return { workflow: wf, newSeed };
}

/// Convert saved workflow format to ComfyUI API format
///
/// Saved format: { nodes: [{ id, type, inputs: [{ name, link?, widget? }], widgets_values: [...] }], links: [[id, origin, origin_slot, target, target_slot, type]] }
/// API format:   { "nodeId": { class_type, inputs: { name: value_or_link } } }
///
/// Key difference: API format puts BOTH link references and widget values into `inputs`, no separate `widgets_values`.
async function convertToApiFormat(wf: Record<string, unknown>): Promise<Record<string, unknown>> {
  const nodes = (wf.nodes ?? []) as Record<string, unknown>[];
  const links = (wf.links ?? []) as unknown[][];
  const apiFormat: Record<string, unknown> = {};

  // Build link lookup: "targetNodeId:targetSlot" → [originNodeId, originSlot]
  const linkMap: Record<string, number[]> = {};
  for (const l of links) {
    linkMap[`${l[3]}:${l[4]}`] = [l[1] as number, l[2] as number];
  }

  // Fetch valid node types from ComfyUI so we only include real execution nodes
  let validTypes: Set<string>;
  try {
    const { data } = await axios.get(`${getBaseUrl()}/object_info`);
    validTypes = new Set(Object.keys(data as Record<string, unknown>));
  } catch {
    validTypes = new Set();
  }

  for (const n of nodes) {
    const nType = (n.type as string) ?? '';
    // Only include nodes whose class_type is registered in ComfyUI's /object_info
    if (validTypes.size > 0 && !validTypes.has(nType)) continue;

    const id = String(n.id);
    const type = nType;
    const nodeInputs = (n.inputs ?? []) as Record<string, unknown>[];
    const wv = (n.widgets_values as unknown[]) ?? [];
    const inputs: Record<string, unknown> = {};
    let wi = 0; // widget_values index

    for (let i = 0; i < nodeInputs.length; i++) {
      const inp = nodeInputs[i];
      const name = inp.name as string;
      const link = linkMap[`${id}:${i}`];

      if (link) {
        // Connected via link → reference [sourceNodeId, sourceSlot]
        inputs[name] = [String(link[0]), link[1]];
      } else if (inp.widget != null) {
        // Widget input → use widget_values value
        // Some nodes (e.g. KSampler seed) produce extra widget_values entries
        // (like control_after_generate). Skip values that don't match the expected type.
        let val = wv[wi];
        const inpType = (inp.type as string) ?? '';
        while (wi < wv.length && !typeMatches(val, inpType)) {
          wi++;
          val = wv[wi];
        }
        wi++;
        inputs[name] = val;
      }
    }

    // Build _meta.title: custom name if set, otherwise class_type
    const customTitle = (n.title as string)
      || (n.properties as Record<string, unknown> | undefined)?.['Node name for S&R'] as string;
    const _meta = { title: (customTitle && customTitle !== type) ? customTitle : type };

    apiFormat[id] = { class_type: type, inputs, _meta };
  }

  return apiFormat;
}

/// Check if a widget value matches the expected input type
function typeMatches(val: unknown, type: string): boolean {
  if (val === undefined || val === null) return true; // accept anything
  switch (type) {
    case 'INT': return typeof val === 'number' && Number.isInteger(val);
    case 'FLOAT': return typeof val === 'number';
    case 'BOOLEAN': return typeof val === 'boolean';
    case 'STRING': return typeof val === 'string';
    case 'COMBO': return typeof val === 'string';
    default: return true;
  }
}

