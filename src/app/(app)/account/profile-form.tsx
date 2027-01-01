"use client";

import { useState } from "react";
import { ProfileFacts, type Person } from "../people/profile-facts";
import { saveProfile, type ProfileState } from "./actions";
import { FormStatus } from "@/components/form-status";
import { Avatar } from "@/components/site/avatar";
import { useKeptForm } from "@/components/use-kept-form";
import { normalizeOrcid, normalizeWebsite, type ProfileInput } from "@/lib/profile";

type Field = { name: keyof ProfileInput; label: string; hint?: string; max: number } & React.InputHTMLAttributes<HTMLInputElement>;

const LINES: Field[] = [
  { name: "name", label: "Full name", hint: "It appears beside everything you do, and on the first page of the paper. A change is recorded in each of your projects.", max: 120, autoComplete: "name" },
  { name: "affiliation", label: "Affiliation", hint: "Your university or organisation.", max: 160, autoComplete: "organization" },
  { name: "field", label: "Field or degree", hint: "For example, Soil ecology, or MSc Environmental science.", max: 160 },
];
const LINKS: Field[] = [
  { name: "website", label: "Website", max: 300, type: "url", inputMode: "url", autoComplete: "url" },
  { name: "orcid", label: "ORCID iD", hint: "Your researcher number, if you have one. You can paste the whole link.", max: 60, autoComplete: "off", spellCheck: false },
];

export function ProfileForm({ id, saved }: { id: string; saved: Person }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<ProfileState>(saveProfile, {});
  const [draft, setDraft] = useState(saved);
  const wrong = Object.keys(state.fields ?? {}).length;

  const line = ({ name, label, hint, max, ...input }: Field) => {
    const error = state.fields?.[name];
    return (
      <div key={name}>
        <label htmlFor={`profile-${name}`} className="label">
          {label}
        </label>
        <input
          id={`profile-${name}`}
          name={name}
          defaultValue={saved[name]}
          maxLength={max}
          className="input mt-1"
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ") || undefined}
          {...input}
        />
        {error && (
          <p id={`${name}-error`} className="field-error">
            {error}
          </p>
        )}
        {hint && (
          <p id={`${name}-hint`} className="mt-1.5 text-base">
            {hint}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="account-profile">
      <form
        {...formProps}
        className="space-y-6"
        onInput={(event) => {
          const form = new FormData(event.currentTarget);
          const text = (key: string) => String(form.get(key) ?? "").trim();
          setDraft({
            email: saved.email,
            name: text("name"),
            affiliation: text("affiliation"),
            field: text("field"),
            bio: text("bio"),
            website: normalizeWebsite(text("website")) ?? "",
            orcid: normalizeOrcid(text("orcid")) ?? "",
          });
        }}
      >
        {LINES.map(line)}
        <div>
          <label htmlFor="profile-bio" className="label">
            About you
          </label>
          <textarea
            id="profile-bio"
            name="bio"
            rows={5}
            defaultValue={saved.bio}
            className="input mt-1 leading-normal"
            aria-invalid={state.fields?.bio ? true : undefined}
            aria-describedby={`bio-hint${state.fields?.bio ? " bio-error" : ""}`}
          />
          {state.fields?.bio && (
            <p id="bio-error" className="field-error">
              {state.fields.bio}
            </p>
          )}
          <p id="bio-hint" className="mt-1.5 text-base">
            What you work on, in a few sentences. {draft.bio.length.toLocaleString("en-GB")} of 1,000 characters.
          </p>
        </div>
        {LINKS.map(line)}
        <FormStatus
          error={state.error ?? (wrong ? `Nothing was saved. Correct ${wrong === 1 ? "the field" : `the ${wrong} fields`} marked above.` : undefined)}
          success={state.saved ? "Profile saved." : undefined}
        />
        <button {...buttonProps}>{pending ? "Saving…" : "Save profile"}</button>
      </form>

      <section aria-labelledby="preview-heading" className="account-preview">
        <h3 id="preview-heading" className="font-bold">
          How others see you
        </h3>
        <div className="account-preview-page">
          <Avatar id={id} size={300} />
          <p className="giant">{draft.name || "Your name"}</p>
          <ProfileFacts person={draft} />
        </div>
        <p className="text-base">The disc is drawn from your account. It stands beside your name everywhere, and never changes.</p>
      </section>
    </div>
  );
}
