/**
 * Interactive `/tidy settings` popup.
 *
 * Previews changes against a copy of `settings.tidy` so cycling an option
 * updates the transcript behind the overlay right away, while `Esc` restores
 * the pre-popup configuration without touching `settings.json`. Only keys the
 * user actually changed are merged into `settings.tidy` on save.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { compactSettings } from "../../src/ui/compact-settings.ts";
import { tr } from "../../src/settings/preferences.ts";
import { display, fields } from "../../src/settings/settings-labels.ts";
import {
  parseConfig,
  readRawTidySettings,
  saveTidySettings,
  type TidyConfig,
} from "./config.ts";

/** Sentinel for surface styles (`userMessageStyle`, `finalReplyStyle`) when unset in `settings.tidy`. */
export const FOLLOW_STYLE = "__follow_style__";

export type SettingValue = boolean | number | string;

export interface TidySettingSpec {
  id: keyof TidyConfig;
  description: string;
  choices(current: SettingValue): SettingValue[];
  readInitial(raw: Record<string, unknown>, config: TidyConfig): SettingValue;
  applyToRaw(raw: Record<string, unknown>, value: SettingValue): void;
  writePatch(patch: Record<string, unknown>, value: SettingValue): void;
  format(value: SettingValue, config: TidyConfig): string;
}

function booleanSpec(id: keyof TidyConfig, description: string): TidySettingSpec {
  return {
    id,
    description,
    choices: () => [true, false],
    readInitial: (_raw, config) => Boolean(config[id]),
    applyToRaw: (raw, value) => {
      raw[id] = Boolean(value);
    },
    writePatch: (patch, value) => {
      patch[id] = Boolean(value);
    },
    format: (value) => String(value),
  };
}

function enumSpec(id: keyof TidyConfig, values: readonly string[], description: string): TidySettingSpec {
  return {
    id,
    description,
    choices: () => [...values],
    readInitial: (_raw, config) => String(config[id]),
    applyToRaw: (raw, value) => {
      raw[id] = String(value);
    },
    writePatch: (patch, value) => {
      patch[id] = String(value);
    },
    format: (value) => String(value),
  };
}

function numberSpec(id: keyof TidyConfig, presets: readonly number[], description: string): TidySettingSpec {
  return {
    id,
    description,
    choices: (current) => {
      const num = typeof current === "number" && Number.isFinite(current) ? current : undefined;
      const merged = num !== undefined && !presets.includes(num) ? [...presets, num].sort((a, b) => a - b) : [...presets];
      return merged;
    },
    readInitial: (_raw, config) => Number(config[id]),
    applyToRaw: (raw, value) => {
      raw[id] = Number(value);
    },
    writePatch: (patch, value) => {
      patch[id] = Number(value);
    },
    format: (value) => String(value),
  };
}

function surfaceStyleValue(rawValue: unknown): "rail" | "frame" | "off" | undefined {
  if (rawValue === "rules") return "rail";
  return rawValue === "rail" || rawValue === "frame" || rawValue === "off" ? rawValue : undefined;
}

function surfaceSpec(id: "userMessageStyle" | "finalReplyStyle", description: string): TidySettingSpec {
  return {
    id,
    description,
    choices: () => [FOLLOW_STYLE, "rail", "frame", "off"],
    readInitial: (raw) => {
      const explicit = surfaceStyleValue(raw[id]);
      if (explicit) return explicit;
      if (id === "finalReplyStyle" && typeof raw.frameFinalReply === "boolean") {
        return raw.frameFinalReply ? "frame" : "off";
      }
      return FOLLOW_STYLE;
    },
    applyToRaw: (raw, value) => {
      if (value === FOLLOW_STYLE) {
        delete raw[id];
      } else {
        raw[id] = value;
      }
      if (id === "finalReplyStyle") delete raw.frameFinalReply;
    },
    writePatch: (patch, value) => {
      patch[id] = value === FOLLOW_STYLE ? undefined : value;
      if (id === "finalReplyStyle") patch.frameFinalReply = undefined;
    },
    format: (value, config) => (value === FOLLOW_STYLE ? `follow style (${config.style})` : String(value)),
  };
}

export const TIDY_SETTINGS: readonly TidySettingSpec[] = [
  enumSpec("collapseTurns", ["afterRun", "live", "off"], "Fold a run's process to one summary line (afterRun, live while streaming, or off)"),
  booleanSpec("groupTools", "Fold consecutive tool calls within a step into one summary line"),
  enumSpec("style", ["rail", "frame"], "How surfaces are edged: rail (top and bottom rules) or frame (rounded box)"),
  numberSpec("bashResultLines", [0, 1, 2, 3, 5, 10], "Collapsed bash output preview height in visual lines (0 hides output until expanded)"),
  booleanSpec("groupOpen", "Start each new tool group open (one row per call) instead of folded"),
  numberSpec("toolRowLines", [1, 2], "Rows a call in an open tool group may occupy before truncating"),
  numberSpec("writeLines", [0, 2, 5, 10, 20], "Collapsed write file preview height in visual lines (0 keeps header only)"),
  booleanSpec("splitDiff", "Render edit diffs and fenced diff blocks as side-by-side panes"),
  numberSpec("diffLines", [0, 3, 5, 10, 20, 40], "Collapsed split-diff body height in rows"),
  numberSpec("diffContext", [0, 1, 2, 3, 4], "Unchanged context lines kept on each side of an edit change (0–4)"),
  surfaceSpec("finalReplyStyle", "Final assistant reply edge style (follows style when unset, or off for pi's default)"),
  surfaceSpec("userMessageStyle", "Your message edge style (follows style when unset, or off for pi's default)"),
  booleanSpec("userMessageFill", "Extend user message edges across the full width instead of hugging text"),
  enumSpec("userMessageAlign", ["left", "right"], "Horizontal alignment of framed or railed user messages"),
  booleanSpec("userMessageTime", "Show message timestamp next to the user icon"),
  enumSpec("messageHeaderStyle", ["inline", "split"], "Message top edge label layout: inline or split with a rule before time"),
  booleanSpec("replyMetrics", "Show mean TTFT and output tok/s next to the time in the final reply's top edge"),
  booleanSpec("foldedReplyGap", "Put one blank row between a folded run's summary line and its reply"),
  booleanSpec("icons", "Show Nerd Font icons on boxes, rows, message labels, and copy chips"),
  booleanSpec("highlightBash", "Syntax-highlight bash commands and inline shell, Python, or Node payloads"),
  booleanSpec("codeBlocks", "Draw fenced code blocks in replies with labelled rules and a copy chip"),
  booleanSpec("renderMarkdown", "Render Markdown files in write previews and expanded read results"),
  booleanSpec("renderLatex", "Highlight LaTeX files and render bare display-math environments"),
  booleanSpec("hexSwatches", "Paint a colored dot in front of hex, rgb(), and hsl() colors in messages"),
  booleanSpec("frameMessages", "Style compaction, branch, custom extension messages, and ! bash runs"),
  booleanSpec("dedupeErrors", "Fold repeated retry error rows into one framed row with ×N"),
  booleanSpec("cleanCopy", "Strip tidy frames and rails when copying fullscreen selections"),
  booleanSpec("backgroundJobs", "Show a background job's live state on a row under the call that started it"),
  booleanSpec("hideJobNotifications", "Don't draw a job's or sub-agent's report again while its call is on screen"),
  booleanSpec("enabled", "Enable pi-tidy across the transcript"),
];

const labels = new Map(Object.values(fields).flat().map(([id, zh, en]) => [id, { zh, en }]));
const help: Partial<Record<keyof TidyConfig, string>> = {
  collapseTurns: "在回答完成后或生成过程中折叠工具调用",
  groupTools: "将同一步骤内的连续调用合为一行",
  style: "消息和工具框默认使用上下横线或圆角边框",
  bashResultLines: "折叠后保留的输出行数，0 表示隐藏输出",
  groupOpen: "新工具组默认列出每次调用",
  toolRowLines: "展开工具组时，每次调用最多占几行",
  writeLines: "写入文件时预览的行数，0 只保留标题",
  splitDiff: "左右对照显示修改前后的代码",
  diffLines: "折叠状态下保留的差异行数",
  diffContext: "每处改动前后保留的原文行数",
  finalReplyStyle: "设置助手回复边框，关闭时沿用 Pi 样式",
  userMessageStyle: "设置用户消息边框，关闭时沿用 Pi 样式",
  userMessageFill: "让用户消息边框占满整行",
  userMessageAlign: "带边框或横线的用户消息靠左或靠右",
  userMessageTime: "在用户图标旁显示时间",
  messageHeaderStyle: "用横线分隔名称和时间",
  replyMetrics: "在助手回复上方显示首字延迟和生成速度",
  foldedReplyGap: "在折叠摘要和回复之间留一空行",
  icons: "在标题、工具和复制按钮中使用 Nerd Font 图标",
  highlightBash: "高亮命令以及内嵌的脚本",
  codeBlocks: "在回复的代码块上显示语言和复制按钮",
  renderMarkdown: "在文件读写预览中渲染 Markdown",
  renderLatex: "高亮 LaTeX 文件并处理独立公式环境",
  hexSwatches: "在颜色值前显示对应的色点",
  frameMessages: "为压缩、分支、扩展消息和命令添加边框",
  dedupeErrors: "将重试时重复的报错合为一行并显示次数",
  cleanCopy: "全屏复制选区时去掉边框和横线",
  backgroundJobs: "在工具调用下方显示后台任务状态",
  hideJobNotifications: "工具调用可见时隐藏重复的任务报告",
  enabled: "为当前对话启用 Tidy",
};

export async function openTidySettingsPopup(
  ctx: ExtensionContext,
  callbacks: {
    onApply(config: TidyConfig): void;
    needsReload(config: TidyConfig): boolean;
  },
  nested = false,
): Promise<void> {
  if (ctx.mode !== "tui" || !ctx.hasUI) {
    ctx.ui.notify("/tidy settings requires interactive mode", "warning");
    return;
  }
  const raw = readRawTidySettings();
  const original = parseConfig(raw);
  let draft = original;
  const rows = TIDY_SETTINGS.map(spec => {
    const initial = spec.readInitial(raw, original);
    return { spec, initial, current: initial, choices: spec.choices(initial) };
  });
  let saved = false;
  try {
    await compactSettings(ctx, nested, {
      title: "Tidy",
      search: true,
      items() {
        return rows.map(({ spec, initial, current }) => {
          const label = labels.get(spec.id);
          const value = typeof current === "boolean" ? (current ? tr("开","On") : tr("关","Off")) : display(current);
          return {
            id: spec.id,
            label: label ? tr(label.zh, label.en) : spec.id,
            currentValue: current === FOLLOW_STYLE ? value + " · " + display(draft.style) : value,
            description: tr(help[spec.id] ?? spec.description, spec.description),
            dirty: initial !== current,
          };
        });
      },
      change(_, id, step) {
        const row = rows.find(r => r.spec.id === id)!;
        const options = row.choices;
        row.current = options[(options.indexOf(row.current) + step + options.length) % options.length]!;
        row.spec.applyToRaw(raw, row.current);
        draft = parseConfig(raw);
        callbacks.onApply(draft);
      },
      reload: () => rows.some(r => r.current !== r.initial) && callbacks.needsReload(draft),
      save() {
        const patch = {};
        for (const { spec, initial, current } of rows)
          if (current !== initial) spec.writePatch(patch, current);
        if (!Object.keys(patch).length) return;
        const config = saveTidySettings(patch);
        saved = true;
        callbacks.onApply(config);
        if (callbacks.needsReload(config))
          ctx.ui.notify(tr("设置已保存，请执行 /reload", "Saved. Run /reload to finish applying."), "info");
      },
    });
  } finally {
    if (!saved && draft !== original) callbacks.onApply(original);
  }
}
