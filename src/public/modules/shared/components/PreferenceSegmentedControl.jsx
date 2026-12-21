import { Fragment } from "react";

export function PreferenceSegmentedControl({
  ariaLabel,
  className,
  disabled = false,
  label,
  onChange,
  options,
  sound = "select",
  value,
}) {
  return (
    <div
      className={`preference-switcher ${className}${disabled ? " is-disabled" : ""}`}
      data-ui-sound={disabled ? "none" : sound}
      role="group"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
    >
      <span>{label}</span>
      {options.map((option, index) => (
        <Fragment key={option.value}>
          {index > 0 && <i aria-hidden="true">/</i>}
          <button
            type="button"
            disabled={disabled}
            aria-pressed={value === option.value}
            title={option.title}
            onClick={() => {
              if (!disabled) onChange(option.value);
            }}
          >
            {option.icon}
            {option.label}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
