/** A value of Codex's settings, as its `config.toml` takes one. */
export type CodexConfigValue = string | number | boolean | readonly CodexConfigValue[] | CodexConfigObject;
export interface CodexConfigObject {
  readonly [key: string]: CodexConfigValue;
}

const BARE_KEY = /^[A-Za-z0-9_-]+$/;

function isObject(value: CodexConfigValue): value is CodexConfigObject {
  return typeof value === 'object' && !Array.isArray(value);
}

/** A value as TOML on one line, as `-c key=value` takes it. */
function toToml(value: CodexConfigValue, at: string): string {
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`The setting ${at} is not a finite number`);
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  if (isObject(value)) {
    const entries = Object.entries(value).map(
      ([key, child]) => `${BARE_KEY.test(key) ? key : JSON.stringify(key)} = ${toToml(child, `${at}.${key}`)}`
    );
    return `{${entries.join(', ')}}`;
  }
  return `[${value.map((item, index) => toToml(item, `${at}[${String(index)}]`)).join(', ')}]`;
}

/**
 * Settings as `-c` overrides: a dotted path to each value that is not an object, as the Codex SDK writes them. An empty object is
 * kept as one, to say that the table is empty.
 */
export function toConfigOverrides(config: CodexConfigObject, prefix = ''): string[] {
  return Object.entries(config).flatMap(([key, value]) => {
    if (key === '') {
      throw new Error('A setting needs a name');
    }
    const at = prefix === '' ? key : `${prefix}.${key}`;
    if (isObject(value) && Object.keys(value).length > 0) {
      return toConfigOverrides(value, at);
    }
    return [`${at}=${toToml(value, at)}`];
  });
}
