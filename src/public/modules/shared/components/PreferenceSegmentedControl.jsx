import { Fragment } from "react";

export function PreferenceSegmentedControl({
  ariaLabel,
  className,
  label,
  onChange,
  options,
  sound = "select",
  value,
}) {
  return (
    <div
      className={`preference-switcher ${className}`}
      data-ui-sound={sound}
      role="group"
      aria-label={ariaLabel}
    >
      <span>{label}</span>
      {options.map((option, index) => (
        <Fragment key={option.value}>
          {index > 0 && <i aria-hidden="true">/</i>}
          <button
            type="button"
            aria-pressed={value === option.value}
            title={option.title}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            {option.label}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
