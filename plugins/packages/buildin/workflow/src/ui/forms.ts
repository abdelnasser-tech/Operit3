import type { ComposeDslContext, ComposeNode } from "../../../../../types/v201/compose-dsl";
import { copy, type ToolDefinition, type ToolParameterSchema, type Workflow, type WorkflowNode, type Value, type Trigger } from "../model";
import { parseNode } from "../validation";

/** Creates a keyed, controlled text field. */
export function field(ctx: ComposeDslContext, key: string, label: string, value: string, change: (value: string) => void, multiline = false): ComposeNode {
  return ctx.UI.OutlinedTextField({ key, label, value, onValueChange: change, singleLine: !multiline, minLines: multiline ? 3 : 1, maxLines: multiline ? 5 : 1, fillMaxWidth: true });
}

/** Presents the outlined dropdown used by the Kotlin node dialogs. */
export function choose(ctx: ComposeDslContext, key: string, label: string, value: string, options: { value: string; label: string }[], change: (value: string) => void): ComposeNode {
  const option = options.find(item => item.value === value);
  return ctx.UI.DropdownMenu({ key, label, text: option === undefined ? value : option.label,
    fillMaxWidth: true, onClick: (index: number) => change(options[index].value),
  }, options.map(item => ctx.UI.Text({ text: item.label, paddingVertical: 8 })));
}

/** Builds choices whose values and labels are identical. */
export function options(values: string[]): { value: string; label: string }[] { return values.map(value => ({ value, label: value })); }

/** Edits a literal value or an exact upstream-node reference. */
function parameterField(ctx: ComposeDslContext, key: string, label: string, value: Value, workflow: Workflow, self: string, change: (value: Value) => void): ComposeNode {
  const referenced = "nodeId" in value;
  return ctx.UI.Column({ fillMaxWidth: true, spacing: 6 }, [
    ctx.UI.Row({ verticalAlignment: "center", spacing: 8 }, [ctx.UI.Text({ text: label, weight: 1 }), ctx.UI.Text({ text: "Referenced node", style: "labelSmall" }),
      ctx.UI.Switch({ checked: referenced, onCheckedChange: checked => {
        if (checked) {
          const source = workflow.nodes.find(node => node.id !== self);
          if (source === undefined) { void ctx.showToast("Create an upstream node first"); return; }
          change({ nodeId: source.id });
        } else change({ value: "" });
      } })]),
    referenced ? choose(ctx, key, "Source", value.nodeId, workflow.nodes.filter(node => node.id !== self).map(node => ({ value: node.id, label: `${node.name} · ${node.id.slice(-6)}` })), nodeId => change({ nodeId }))
      : field(ctx, key, "Static value", value.value, text => change({ value: text }), true),
  ]);
}

/** Renders one tool parameter using its declared type and an upstream reference switch. */
function toolParameterField(ctx: ComposeDslContext, key: string, schema: ToolParameterSchema, value: Value, workflow: Workflow, self: string, change: (value: Value) => void): ComposeNode {
  const type = schema.type.trim().toLowerCase();
  const referenced = "nodeId" in value;
  const referenceToggle = ctx.UI.Row({ verticalAlignment: "center", spacing: 8 }, [
    ctx.UI.Text({ text: schema.name + (schema.required ? " · Required" : " · Optional"), weight: 1 }),
    ctx.UI.Switch({ checked: referenced, onCheckedChange: checked => {
      if (checked) {
        const source = workflow.nodes.find(node => node.id !== self);
        if (source === undefined) { void ctx.showToast("Create an upstream node first"); return; }
        change({ nodeId: source.id });
      } else change({ value: schema.default ?? "" });
    } }),
    ctx.UI.Text({ text: referenced ? "Referenced node" : "Fixed value", style: "labelSmall" }),
  ]);
  const input = referenced
    ? choose(ctx, key + ":source", "Source", value.nodeId, workflow.nodes.filter(node => node.id !== self).map(node => ({ value: node.id, label: `${node.name} · ${node.id.slice(-6)}` })), nodeId => change({ nodeId }))
    : ["bool", "boolean"].includes(type)
      ? ctx.UI.Row({ verticalAlignment: "center", spacing: 8 }, [
        ctx.UI.Text({ text: value.value === "true" ? "On" : "Off", weight: 1 }),
        ctx.UI.Switch({ checked: value.value === "true", onCheckedChange: checked => change({ value: String(checked) }) }),
      ])
      : field(ctx, key, schema.description || schema.name, value.value, text => change({ value: text }), ["array", "object", "json"].includes(type));
  return ctx.UI.Column({ fillMaxWidth: true, spacing: 5 }, [
    referenceToggle,
    ...(schema.description ? [ctx.UI.Text({ text: schema.description, style: "bodySmall", color: "onSurfaceVariant" })] : []),
    input,
  ]);
}

/** Edits integral values with visible validation instead of silently coercing text. */
function integer(ctx: ComposeDslContext, key: string, label: string, value: number, change: (value: number) => void): ComposeNode {
  return field(ctx, key, label, String(value), text => {
    if (!/^-?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) { void ctx.showToast("Enter a whole integer"); return; }
    change(Number(text));
  });
}

/** Builds schedule-specific inputs using the original configuration names. */
export function scheduleForm(ctx: ComposeDslContext, node: Trigger, change: (node: WorkflowNode) => void): ComposeNode[] {
  const c = node.triggerConfig;
  /** Replaces one configured schedule field. */
  const set = (key: string, value: string): void => change({ ...node, triggerConfig: { ...c, [key]: value } });
  return [
    choose(ctx, `${node.id}:schedule`, "Schedule type", c.schedule_type, [{ value: "interval", label: "Run on an interval" }, { value: "specific_time", label: "Specific time" }, { value: "cron", label: "Cron expression" }], value => {
      const config = { enabled: "true", repeat: "true", schedule_type: value };
      if (value === "interval") change({ ...node, triggerConfig: { ...config, interval_ms: "900000" } });
      if (value === "specific_time") change({ ...node, triggerConfig: { ...config, repeat: "false", specific_time: "2026-12-31 12:00:00" } });
      if (value === "cron") change({ ...node, triggerConfig: { ...config, cron_expression: "0 9 * * *" } });
    }),
    ...(c.schedule_type === "interval" ? [field(ctx, `${node.id}:interval`, "Interval (ms, minimum 1000, no maximum)", c.interval_ms, value => set("interval_ms", value))] : []),
    ...(c.schedule_type === "specific_time" ? [field(ctx, `${node.id}:time`, "Local time YYYY-MM-DD HH:mm:ss", c.specific_time, value => set("specific_time", value))] : []),
    ...(c.schedule_type === "cron" ? [field(ctx, `${node.id}:cron`, "Cron: minute hour day month weekday", c.cron_expression, value => set("cron_expression", value)),
      choose(ctx, `${node.id}:presets`, "Common schedules", c.cron_expression, [{ value: "0 9 * * *", label: "Every day 09:00" }, { value: "0 9 * * 1-5", label: "Weekdays 09:00" }, { value: "*/15 * * * *", label: "Every 15 minutes" }], value => set("cron_expression", value))] : []),
    ctx.UI.Row({ spacing: 8, verticalAlignment: "center" }, [ctx.UI.Text({ text: "Repeat", weight: 1 }), ctx.UI.Switch({ checked: c.repeat === "true", onCheckedChange: value => set("repeat", String(value)) })]),
    ctx.UI.Row({ spacing: 8, verticalAlignment: "center" }, [ctx.UI.Text({ text: "Enable schedule", weight: 1 }), ctx.UI.Switch({ checked: c.enabled === "true", onCheckedChange: value => set("enabled", String(value)) })]),
    ctx.UI.Text({ text: "Checked against the host local time, with one-minute precision. Background execution depends on the host lifecycle.", style: "bodySmall", color: "onSurfaceVariant" }),
  ];
}

/** Renders all node-specific settings with typed parameter references. */
export function nodeForm(ctx: ComposeDslContext, workflow: Workflow, node: WorkflowNode, tools: ToolDefinition[], change: (node: WorkflowNode) => void, configureSchedule: () => void): ComposeNode[] {
  const UI = ctx.UI;
  const content: ComposeNode[] = [
    field(ctx, `${node.id}:name`, "Node name", node.name, name => change({ ...node, name })),
    field(ctx, `${node.id}:description`, "Description", node.description, description => change({ ...node, description })),
  ];
  if (node.type === "trigger") {
    content.push(choose(ctx, `${node.id}:trigger`, "Trigger method", node.triggerType, [{ value: "manual", label: "Manual" }, { value: "schedule", label: "Scheduled" }, { value: "app_open", label: "App cold start" }, { value: "event", label: "Host event" }], value => {
      const next = copy(node);
      next.triggerType = value as Trigger["triggerType"];
      next.triggerConfig = value === "schedule" ? { schedule_type: "interval", interval_ms: "900000", enabled: "true", repeat: "true" } : value === "event" ? { topic: "app.lifecycle.resumed" } : {};
      change(next);
    }));
    if (node.triggerType === "schedule") content.push(UI.Button({ text: "Configure scheduled trigger", fillMaxWidth: true, onClick: configureSchedule }), UI.Text({ text: "Scheduled trigger configured", style: "bodySmall", color: "primary" }));
    if (node.triggerType === "app_open") content.push(UI.Text({ text: "This workflow triggers automatically after the app starts.", style: "bodySmall", color: "onSurfaceVariant" }));
    if (node.triggerType === "event") content.push(choose(ctx, `${node.id}:topic`, "Event", node.triggerConfig.topic,
      options(["app.lifecycle.resumed", "system.network.changed", "system.power.connected", "system.power.disconnected", "system.screen.on", "system.screen.off", "system.battery.low", "system.battery.okay"]), topic => change({ ...node, triggerConfig: { topic } })));
  }
  if (node.type === "execute") {
    const orderedTools = [...tools].sort((left, right) => left.name.localeCompare(right.name));
    const selectedTool = orderedTools.find(tool => tool.name === node.actionType);
    content.push(choose(ctx, `${node.id}:tools`, "Execute tool", node.actionType, orderedTools.map(tool => ({ value: tool.name, label: tool.name })), actionType => {
      const tool = orderedTools.find(item => item.name === actionType);
      if (tool === undefined) throw new Error(`Tool metadata does not exist: ${actionType}`);
      const actionConfig = Object.fromEntries(tool.parameters.map(parameter => [parameter.name, node.actionConfig[parameter.name] ?? { value: parameter.default ?? "" }]));
      change({ ...node, actionType, actionConfig });
    }));
    if (selectedTool?.description) content.push(UI.Text({ text: selectedTool.description, style: "bodySmall", color: "onSurfaceVariant" }));
    if (selectedTool) {
      for (const schema of selectedTool.parameters) {
        content.push(toolParameterField(ctx, `${node.id}:param:${schema.name}`, schema, node.actionConfig[schema.name] ?? { value: schema.default ?? "" }, workflow, node.id,
          next => change({ ...node, actionConfig: { ...node.actionConfig, [schema.name]: next } })));
      }
      if (selectedTool.parameters.length === 0) content.push(UI.Text({ text: "This tool needs no parameters", style: "bodySmall", color: "onSurfaceVariant" }));
    }
    content.push(UI.Row({ spacing: 8, verticalAlignment: "center" }, [UI.Text({ text: "JavaScript execution mode", weight: 1 }), UI.Switch({ checked: node.jsCode !== null, onCheckedChange: value => change({ ...node, jsCode: value ? "return inputs;" : null }) })]));
    if (node.jsCode !== null) content.push(field(ctx, `${node.id}:js`, "Script (return the result, await supported)", node.jsCode, jsCode => change({ ...node, jsCode }), true), UI.Text({ text: "inputs, trigger, Tools, and toolCall are available. The script runs directly in the plugin environment.", style: "bodySmall" }));
  }
  if (node.type === "condition") content.push(
    parameterField(ctx, `${node.id}:left`, "Left value", node.left, workflow, node.id, left => change({ ...node, left })),
    choose(ctx, `${node.id}:operator`, "Comparison", node.operator, [
      { value: "EQ", label: "=" }, { value: "NE", label: "≠" }, { value: "GT", label: ">" },
      { value: "GTE", label: "≥" }, { value: "LT", label: "<" }, { value: "LTE", label: "≤" },
      { value: "CONTAINS", label: "Contains" }, { value: "NOT_CONTAINS", label: "Does not contain" }, { value: "IN", label: "Is in" }, { value: "NOT_IN", label: "Is not in" },
    ], operator => change(parseNode({ ...node, operator }))),
    parameterField(ctx, `${node.id}:right`, "Right value (IN uses a JSON array)", node.right, workflow, node.id, right => change({ ...node, right })),
  );
  if (node.type === "logic") content.push(choose(ctx, `${node.id}:logic`, "Logic operation", node.operator, [{ value: "AND", label: "AND" }, { value: "OR", label: "OR" }], operator => change(parseNode({ ...node, operator }))), UI.Text({ text: "Applies the operation to the boolean results of successfully completed incoming connections.", style: "bodySmall" }));
  if (node.type === "extract") {
    content.push(choose(ctx, `${node.id}:mode`, "Operation mode", node.mode, [
      { value: "REGEX", label: "Regex extraction" }, { value: "JSON", label: "JSON extraction" }, { value: "SUB", label: "Slice string" },
      { value: "CONCAT", label: "Concatenate strings" }, { value: "RANDOM_INT", label: "Random integer" }, { value: "RANDOM_STRING", label: "Random string" },
    ], mode => change(parseNode({ ...node, mode }))));
    if (node.mode !== "RANDOM_INT" && node.mode !== "RANDOM_STRING") content.push(parameterField(ctx, `${node.id}:source`, "Source data", node.source, workflow, node.id, source => change({ ...node, source })));
    if (node.mode === "REGEX" || node.mode === "JSON") content.push(field(ctx, `${node.id}:expression`, node.mode === "JSON" ? "JSON path, e.g. $.data[0].name" : "Regular expression", node.expression, expression => change({ ...node, expression })));
    if (node.mode === "REGEX") content.push(integer(ctx, `${node.id}:group`, "Capture group (0 means the whole match)", node.group, group => change({ ...node, group })));
    if (node.mode === "SUB") content.push(integer(ctx, `${node.id}:start`, "Start", node.startIndex, startIndex => change({ ...node, startIndex })), integer(ctx, `${node.id}:length`, "Length (-1 means to the end)", node.length, length => change({ ...node, length })));
    if (node.mode === "CONCAT") {
      node.others.forEach((value, index) => content.push(parameterField(ctx, `${node.id}:other:${index}`, `Concatenated value ${index + 1}`, value, workflow, node.id, next => change({ ...node, others: node.others.map((item, i) => i === index ? next : item) }))));
      content.push(UI.Button({ text: "Add concatenated value", onClick: () => change({ ...node, others: [...node.others, { value: "" }] }) }), UI.Button({ text: "Remove last item", enabled: node.others.length > 0, onClick: () => change({ ...node, others: node.others.slice(0, -1) }) }));
    }
    if (node.mode === "RANDOM_INT" || node.mode === "RANDOM_STRING") {
      content.push(UI.Row({ spacing: 8, verticalAlignment: "center" }, [UI.Text({ text: "Use fixed value", weight: 1 }), UI.Switch({ checked: node.useFixed, onCheckedChange: useFixed => change({ ...node, useFixed }) })]));
      if (node.useFixed) content.push(field(ctx, `${node.id}:fixed`, "Fixed value", node.fixedValue, fixedValue => change({ ...node, fixedValue })));
      else if (node.mode === "RANDOM_INT") content.push(integer(ctx, `${node.id}:min`, "Minimum value", node.randomMin, randomMin => change({ ...node, randomMin })), integer(ctx, `${node.id}:max`, "Maximum value (inclusive)", node.randomMax, randomMax => change({ ...node, randomMax })));
      else content.push(integer(ctx, `${node.id}:randomLength`, "Length", node.randomStringLength, randomStringLength => change({ ...node, randomStringLength })), field(ctx, `${node.id}:charset`, "Character set", node.randomStringCharset, randomStringCharset => change({ ...node, randomStringCharset })));
    }
  }
  return content;
}
