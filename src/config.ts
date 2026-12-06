import {
  ErrorId,
  presetSeverity as enlintPresetSeverity,
  replacedRuleIds,
  type Severity,
} from "@textoic/enlint";
import type { Config, IgnoredCases } from "@textoic/enlint/types";

export type { Severity };

export type ActiveSeverity = Exclude<Severity, "off">;

export type RuleOptions = { ignore?: string[] } & Record<string, unknown>;

export type RuleSetting = Severity | [Severity] | [Severity, RuleOptions];

export type Preset = "human" | "ai" | "recommended" | "all";

export const defaultPreset: Preset = "human";

export const autoLocale = "auto";

export type RuleSettings = Record<string, RuleSetting>;

export type TextoicConfig = {
  extends?: Preset;
  locale?: string;
  rules?: RuleSettings;
  presetRules?: Partial<Record<Preset, RuleSettings>>;
};

export type ResolvedRule = {
  severity: ActiveSeverity;
  options: Record<string, unknown>;
  ignore: string[];
};

export type ResolvedConfig = {
  preset: Preset;
  locale: string;
  rules: Partial<Record<ErrorId, ResolvedRule>>;
  problems: string[];
};

type RuleState = {
  severity: Severity;
  options: Record<string, unknown>;
  ignore: string[];
};

const severities: Severity[] = ["off", "hint", "info", "warn", "error"];

export const ruleIds: ErrorId[] = Object.values(ErrorId);

const isRuleId = (id: string): id is ErrorId =>
  (ruleIds as string[]).includes(id);

const rulesNamedBy = (id: string): string[] => replacedRuleIds[id] ?? [id];

const isSeverity = (value: unknown): value is Severity =>
  severities.includes(value as Severity);

const presetSeverity: Record<Preset, (id: ErrorId) => Severity> = {
  human: (id) => enlintPresetSeverity("human", id),
  ai: (id) => enlintPresetSeverity("ai", id),
  recommended: (id) => enlintPresetSeverity("human", id),
  all: () => "warn",
};

export const severityInPreset = (preset: Preset, id: ErrorId): Severity =>
  presetSeverity[preset](id);

const presetRules = (preset: Preset): Record<string, RuleState> =>
  Object.fromEntries(
    ruleIds.map((id) => [
      id,
      { severity: presetSeverity[preset](id), options: {}, ignore: [] },
    ]),
  );

const settingParts = (setting: RuleSetting): [unknown, RuleOptions] =>
  Array.isArray(setting) ? [setting[0], setting[1] ?? {}] : [setting, {}];

const withoutIgnore = (options: RuleOptions) =>
  Object.fromEntries(
    Object.entries(options).filter(([key]) => key !== "ignore"),
  );

const union = (one: string[], other: string[]) => [
  ...new Set([...one, ...other]),
];

const mergedRule = (previous: RuleState, setting: RuleSetting): RuleState => {
  const [severity, options] = settingParts(setting);
  return {
    severity: severity as Severity,
    options: { ...previous.options, ...withoutIgnore(options) },
    ignore: union(previous.ignore, options.ignore ?? []),
  };
};

const problemWith = (id: string, setting: RuleSetting) => {
  if (!isRuleId(id)) {
    return `Unknown rule "${id}".`;
  }

  const [severity] = settingParts(setting);
  return isSeverity(severity)
    ? undefined
    : `Rule "${id}" has severity ${JSON.stringify(severity)}; use one of ${severities.join(", ")}.`;
};

type Merged = { rules: Record<string, RuleState>; problems: string[] };

const settingsOf = (layer: TextoicConfig): [string, RuleSetting][] =>
  Object.entries(layer.rules ?? {}).flatMap(([id, setting]) =>
    rulesNamedBy(id).map((named): [string, RuleSetting] => [named, setting]),
  );

const applyLayer = (merged: Merged, layer: TextoicConfig): Merged =>
  settingsOf(layer).reduce(({ rules, problems }: Merged, [id, setting]) => {
    const problem = problemWith(id, setting);
    return problem == null
      ? {
          rules: { ...rules, [id]: mergedRule(rules[id], setting) },
          problems,
        }
      : { rules, problems: [...problems, problem] };
  }, merged);

export const presetOf = (layers: (TextoicConfig | undefined)[]): Preset =>
  layers.reduce(
    (preset: Preset, layer) => layer?.extends ?? preset,
    defaultPreset,
  );

const localeOf = (layers: TextoicConfig[]) =>
  layers.reduce((locale: string, layer) => layer.locale ?? locale, autoLocale);

const isActive = (
  entry: [string, RuleState],
): entry is [ErrorId, RuleState & { severity: ActiveSeverity }] =>
  entry[1].severity !== "off";

export const resolveConfig = (
  ...given: (TextoicConfig | undefined)[]
): ResolvedConfig => {
  const layers = given.filter((layer): layer is TextoicConfig => layer != null);
  const preset = presetOf(layers);
  const { rules, problems } = layers.reduce(applyLayer, {
    rules: presetRules(preset),
    problems: [],
  });
  return {
    preset,
    locale: localeOf(layers),
    rules: Object.fromEntries(Object.entries(rules).filter(isActive)),
    problems,
  };
};

const hasOptions = (options: Record<string, unknown>) =>
  Object.keys(options).length > 0;

const ignoredCasesOf = (resolved: ResolvedConfig): IgnoredCases =>
  Object.fromEntries(
    Object.entries(resolved.rules)
      .filter(([, rule]) => rule.ignore.length > 0)
      .map(([id, rule]) => [id, rule.ignore]),
  );

export const toEnlintConfig = (resolved: ResolvedConfig): Config => ({
  locale: resolved.locale,
  ignore: ignoredCasesOf(resolved),
  ...Object.fromEntries(
    Object.entries(resolved.rules).map(([id, rule]) => [
      id,
      hasOptions(rule.options) ? rule.options : true,
    ]),
  ),
});

const ruleSettingOf = (config: TextoicConfig, rule: string): RuleSetting =>
  config.rules?.[rule] ?? "warn";

const withRule = (
  config: TextoicConfig,
  rule: string,
  setting: RuleSetting,
): TextoicConfig => ({
  ...config,
  rules: { ...config.rules, [rule]: setting },
});

export const withPreset = (
  config: TextoicConfig,
  preset: Preset,
): TextoicConfig => ({ ...config, extends: preset });

const storedUnder = (preset: Preset): Preset =>
  preset === "recommended" ? "human" : preset;

const withoutEmpty = (saved: Partial<Record<Preset, RuleSettings>>) =>
  Object.fromEntries(
    Object.entries(saved).filter(([, rules]) => Object.keys(rules).length > 0),
  );

export const switchPreset = (
  config: TextoicConfig,
  preset: Preset,
): TextoicConfig => {
  const saved = {
    ...config.presetRules,
    [storedUnder(presetOf([config]))]: config.rules ?? {},
  };
  const { [storedUnder(preset)]: rules = {}, ...others } = saved;
  return {
    ...config,
    extends: preset,
    rules,
    presetRules: withoutEmpty(others),
  };
};

export const resetToPreset = (config: TextoicConfig): TextoicConfig => ({
  ...config,
  rules: {},
});

export const hasOwnRules = (config: TextoicConfig) =>
  Object.keys(config.rules ?? {}).length > 0;

export const withLocale = (
  config: TextoicConfig,
  locale: string,
): TextoicConfig => ({ ...config, locale });

export const withSeverity = (
  config: TextoicConfig,
  rule: string,
  severity: Severity,
): TextoicConfig => {
  const [, options] = settingParts(ruleSettingOf(config, rule));
  return withRule(
    config,
    rule,
    hasOptions(options) ? [severity, options] : severity,
  );
};

const severityOrDefault = (config: TextoicConfig, rule: string): Severity => {
  const [severity] = settingParts(ruleSettingOf(config, rule));
  return isSeverity(severity) ? severity : "warn";
};

const editIgnored = (
  config: TextoicConfig,
  rule: string,
  edit: (ignored: string[]) => string[],
): TextoicConfig => {
  const [, options] = settingParts(ruleSettingOf(config, rule));
  const ignore = edit(options.ignore ?? []);
  return withRule(config, rule, [
    severityOrDefault(config, rule),
    { ...options, ignore },
  ]);
};

export const withIgnoredCase = (
  config: TextoicConfig,
  rule: string,
  key: string,
): TextoicConfig =>
  editIgnored(config, rule, (ignored) => union(ignored, [key]));

export const withoutIgnoredCase = (
  config: TextoicConfig,
  rule: string,
  key: string,
): TextoicConfig =>
  editIgnored(config, rule, (ignored) =>
    ignored.filter((entry) => entry !== key),
  );

export const ignoredCasesIn = (config: TextoicConfig, rule: string) =>
  settingParts(ruleSettingOf(config, rule))[1].ignore ?? [];

export const severityIn = (
  config: TextoicConfig,
  rule: string,
): Severity | undefined => {
  const setting = config.rules?.[rule];
  return setting == null ? undefined : severityOrDefault(config, rule);
};
