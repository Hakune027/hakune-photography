export function Field({ label, value = "", onChange, multiline = false, rows = 4, type = "text", hint }) {
  const Input = multiline ? "textarea" : "input";
  return (
    <label className={`studio-field${multiline ? " is-multiline" : ""}`}>
      <span>{label}</span>
      <Input
        type={multiline ? undefined : type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={multiline ? rows : undefined}
        step={type === "number" ? "any" : undefined}
        inputMode={type === "number" ? "decimal" : undefined}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
