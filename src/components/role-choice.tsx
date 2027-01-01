import type { UsualRole } from "@/lib/usual-role";

const CHOICES: [UsualRole, string, string][] = [
  ["student", "Student", "I write the paper."],
  ["professor", "Professor", "I supervise and review."],
];

type Props = { value?: UsualRole | null; defaultValue?: UsualRole | null; onChange?(role: UsualRole): void; legend: string; problem?: string; children?: React.ReactNode };

/** Two boxes, one answer. Inside a form it is sent as `role`. */
export function RoleChoice({ value, defaultValue, onChange, legend, problem, children }: Props) {
  return (
    <fieldset className="min-w-0" aria-describedby={problem ? "role-problem" : undefined}>
      <legend className="label mb-1">{legend}</legend>
      <div className="role-choice">
        {CHOICES.map(([role, name, what]) => (
          <label key={role} className="role-box">
            <input
              type="radio"
              name="role"
              value={role}
              required
              data-missing={problem ? "" : undefined}
              {...(onChange ? { checked: value === role, onChange: () => onChange(role) } : { defaultChecked: defaultValue === role })}
            />
            <span>
              <strong>{name}</strong>
              <span className="block text-base">{what}</span>
            </span>
          </label>
        ))}
      </div>
      {problem && (
        <p id="role-problem" role="alert" className="field-error">
          {problem}
        </p>
      )}
      {children}
    </fieldset>
  );
}
