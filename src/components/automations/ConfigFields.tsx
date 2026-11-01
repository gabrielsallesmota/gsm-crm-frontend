import type { EditableSchema, SchemaProperty } from "../../types/automationPlatform";
import styles from "./Automations.module.css";

/**
 * Formulário gerado a partir do schema da definição (subconjunto de JSON Schema validado pelo
 * backend): texto, opções, número, sim/não e lista de textos (uma por linha). Quem decide o que
 * é válido é o backend — aqui só monta os campos e converte os tipos.
 */
export function ConfigFields({
  schema,
  value,
  onChange,
  disabled,
  idPrefix,
}: {
  schema: EditableSchema;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled?: boolean | undefined;
  idPrefix: string;
}) {
  const entries = Object.entries(schema.properties ?? {});
  if (entries.length === 0) return null;
  const required = new Set(schema.required ?? []);

  function set(name: string, next: unknown) {
    onChange({ ...value, [name]: next });
  }

  return (
    <div className={styles.configFields}>
      {entries.map(([name, spec]) => (
        <Field
          key={name}
          id={`${idPrefix}-${name}`}
          name={name}
          spec={spec}
          required={required.has(name)}
          value={value[name]}
          disabled={disabled}
          onChange={(next) => set(name, next)}
        />
      ))}
    </div>
  );
}

function Field({
  id,
  name,
  spec,
  required,
  value,
  disabled,
  onChange,
}: {
  id: string;
  name: string;
  spec: SchemaProperty;
  required: boolean;
  value: unknown;
  disabled?: boolean | undefined;
  onChange: (next: unknown) => void;
}) {
  const label = `${spec.title || name}${required ? " *" : ""}`;
  if (spec.type === "boolean") {
    return (
      <label className={styles.switch} htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
    );
  }
  return (
    <div className={styles.configField}>
      <label htmlFor={id}>{label}</label>
      {spec.type === "string" && spec.enum ? (
        <select
          id={id}
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">—</option>
          {spec.enum.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      ) : spec.type === "string" ? (
        (spec.maxLength ?? 0) > 200 ? (
          <textarea
            id={id}
            rows={3}
            maxLength={spec.maxLength}
            value={typeof value === "string" ? value : ""}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            id={id}
            type="text"
            maxLength={spec.maxLength}
            value={typeof value === "string" ? value : ""}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      ) : spec.type === "array" ? (
        <textarea
          id={id}
          rows={3}
          value={Array.isArray(value) ? value.join("\n") : ""}
          disabled={disabled}
          placeholder="Um item por linha"
          onChange={(e) =>
            onChange(
              e.target.value
                .split("\n")
                .map((v) => v.trim())
                .filter(Boolean),
            )
          }
        />
      ) : (
        <input
          id={id}
          type="number"
          min={spec.minimum}
          max={spec.maximum}
          step={spec.type === "integer" ? 1 : "any"}
          value={typeof value === "number" ? String(value) : ""}
          disabled={disabled}
          onChange={(e) =>
            onChange(e.target.value === "" ? null : Number(e.target.value))
          }
        />
      )}
      {spec.description && <span className={styles.hint}>{spec.description}</span>}
    </div>
  );
}
