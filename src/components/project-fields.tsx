import { CITATION_STYLES, CITATION_STYLE_LABELS, type FieldErrors, type ProjectInput } from "@/lib/validation";

type Defaults = Partial<{ title: string; description: string; deadline: string | null; citation_style: string }>;

function describedBy(name: string, errors?: FieldErrors<ProjectInput>, hint?: boolean) {
  const ids = [hint ? `${name}-hint` : null, errors?.[name as keyof ProjectInput] ? `${name}-error` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

/** Shared title/description/deadline/citation-style inputs for create and settings forms. */
export function ProjectFields({ defaults = {}, errors }: { defaults?: Defaults; errors?: FieldErrors<ProjectInput> }) {
  return (
    <>
      <div>
        <label htmlFor="title" className="label">
          Title
        </label>
        <input
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={defaults.title}
          className="input mt-1"
          aria-invalid={errors?.title ? true : undefined}
          aria-describedby={describedBy("title", errors)}
        />
        {errors?.title && (
          <p id="title-error" className="field-error">
            {errors.title}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="description" className="label">
          Description <span className="font-normal text-slate-600">(optional)</span>
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={5000}
          defaultValue={defaults.description}
          className="input mt-1"
          aria-invalid={errors?.description ? true : undefined}
          aria-describedby={describedBy("description", errors)}
        />
        {errors?.description && (
          <p id="description-error" className="field-error">
            {errors.description}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="deadline" className="label">
            Deadline <span className="font-normal text-slate-600">(optional)</span>
          </label>
          <input
            id="deadline"
            name="deadline"
            type="date"
            defaultValue={defaults.deadline ?? undefined}
            className="input mt-1"
            aria-invalid={errors?.deadline ? true : undefined}
            aria-describedby={describedBy("deadline", errors)}
          />
          {errors?.deadline && (
            <p id="deadline-error" className="field-error">
              {errors.deadline}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="citation_style" className="label">
            Citation style
          </label>
          <select
            id="citation_style"
            name="citation_style"
            defaultValue={defaults.citation_style ?? "apa"}
            className="input mt-1"
            aria-invalid={errors?.citation_style ? true : undefined}
            aria-describedby={describedBy("citation_style", errors)}
          >
            {CITATION_STYLES.map((s) => (
              <option key={s} value={s}>
                {CITATION_STYLE_LABELS[s]}
              </option>
            ))}
          </select>
          {errors?.citation_style && (
            <p id="citation_style-error" className="field-error">
              {errors.citation_style}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
