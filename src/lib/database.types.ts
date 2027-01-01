// Database types for supabase-js.
// Hand-written to match supabase/migrations. Regenerate from the linked project with:
//   npx supabase gen types typescript --remote > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type MemberRole = "professor" | "student";
export type CitationStyleEnum = "apa" | "mla" | "chicago" | "harvard" | "ieee" | "vancouver";

export type SectionStatus = "not_started" | "drafting" | "ready_for_review" | "approved";
export type SourceKind = "pdf" | "doi" | "url";
export type SourceStatus = "pending" | "approved" | "questioned";

export type SuggestionKind = "clarity" | "grammar" | "tighten";
export type SuggestionDecision = "approved" | "rejected";
export type VersionReason = "manual" | "status" | "suggestion" | "autosave" | "restore";
/** One line of section_versions.diff. Removed lines are numbered in the old text, added ones in the new. */
export type DiffLine = { op: "removed" | "added"; line: number; text: string };

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string | null;
          display_name: string;
          created_at: string;
          affiliation: string;
          field: string;
          bio: string;
          website: string;
          orcid: string;
        };
        Insert: never;
        Update: { display_name?: string };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          title: string;
          description: string;
          deadline: string | null;
          citation_style: CitationStyleEnum;
          created_by: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          deleted_by: string | null;
          practice: boolean;
        };
        Insert: never;
        Update: {
          title?: string;
          description?: string;
          deadline?: string | null;
          citation_style?: CitationStyleEnum;
        };
        Relationships: [];
      };
      project_members: {
        Row: { project_id: string; user_id: string; role: MemberRole; joined_at: string };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      invites: {
        Row: {
          id: string;
          project_id: string;
          email: string;
          token_hash: string;
          created_by: string;
          created_at: string;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
          cancelled_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      activity_log: {
        Row: {
          id: number;
          project_id: string;
          actor_id: string | null;
          event_type: string;
          entity_type: string;
          entity_id: string;
          payload: Json;
          created_at: string;
          prev_hash: string;
          hash: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sections: {
        Row: {
          id: string;
          project_id: string;
          title: string;
          position: number;
          status: SectionStatus;
          content: Json;
          version: number;
          steps_hash: string;
          word_count: number;
          last_edited_at: string | null;
          last_edited_by: string | null;
          created_by: string | null;
          created_at: string;
          word_goal: number | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      section_steps: {
        Row: {
          id: number;
          section_id: string;
          project_id: string;
          version: number;
          step: Json;
          client_id: string;
          author_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sources: {
        Row: {
          id: string;
          project_id: string;
          kind: SourceKind;
          title: string;
          authors: string;
          year: number | null;
          link: string | null;
          file_path: string | null;
          uploaded_by: string;
          created_at: string;
          status: SourceStatus;
          review_note: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          withdrawn_at: string | null;
          withdrawn_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      comment_threads: {
        Row: {
          id: string;
          project_id: string;
          section_id: string;
          quoted_text: string;
          created_by: string;
          created_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      comments: {
        Row: {
          id: string;
          thread_id: string;
          project_id: string;
          author_id: string;
          body: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      comment_reads: {
        Row: {
          thread_id: string;
          user_id: string;
          read_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_requests: {
        Row: {
          id: string;
          project_id: string;
          section_id: string;
          kind: SuggestionKind;
          original: string;
          requested_by: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_suggestions: {
        Row: {
          id: string;
          project_id: string;
          section_id: string;
          kind: SuggestionKind;
          original: string;
          suggested: string;
          model: string;
          prompt_version: string;
          requested_by: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_suggestion_decisions: {
        Row: {
          suggestion_id: string;
          project_id: string;
          decision: SuggestionDecision;
          note: string;
          decided_by: string;
          decided_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      section_versions: {
        Row: {
          id: string;
          project_id: string;
          section_id: string;
          number: number;
          reason: VersionReason;
          restored_from: string | null;
          title: string;
          status: SectionStatus;
          content: Json;
          step_version: number;
          steps_hash: string;
          word_count: number;
          diff: DiffLine[];
          author_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_project: {
        Args: {
          p_title: string;
          p_description: string;
          p_deadline: string | null;
          p_citation_style: CitationStyleEnum;
        };
        Returns: string;
      };
      create_invite: {
        Args: { p_project_id: string; p_email: string };
        Returns: { invite_id: string; token: string; expires_at: string }[];
      };
      get_invite_preview: {
        Args: { p_token: string };
        Returns: {
          project_title: string;
          invited_by: string;
          email: string;
          expires_at: string;
          status: "valid" | "used" | "expired";
        }[];
      };
      accept_invite: { Args: { p_token: string }; Returns: string };
      verify_activity_chain: {
        Args: { p_project_id: string };
        Returns: { id: number; problem: string }[];
      };
      cancel_invite: { Args: { p_invite_id: string }; Returns: undefined };
      edit_source: { Args: { p_source_id: string; p_title: string; p_authors: string; p_year: number | null; p_link: string | null }; Returns: undefined };
      withdraw_source: { Args: { p_source_id: string; p_withdrawn: boolean }; Returns: undefined };
      rename_section: { Args: { p_section_id: string; p_title: string }; Returns: undefined };
      remove_section: { Args: { p_section_id: string }; Returns: undefined };
      update_profile: {
        Args: { p_name: string; p_affiliation: string; p_field: string; p_bio: string; p_website: string; p_orcid: string };
        Returns: undefined;
      };
      /** Null unless the reader is that person or works with them. */
      profile_of: { Args: { p_user_id: string }; Returns: Json };
      start_practice: { Args: Record<PropertyKey, never>; Returns: string };
      delete_project: { Args: { p_project_id: string }; Returns: undefined };
      restore_project: { Args: { p_project_id: string }; Returns: undefined };
      deleted_projects: {
        Args: Record<PropertyKey, never>;
        Returns: { project_id: string; title: string; role: MemberRole; deleted_at: string; deleted_by_name: string; removable: boolean }[];
      };
      /** These return the paths of files in the `sources` bucket that the server has to delete. */
      end_practice: { Args: { p_project_id: string }; Returns: string[] };
      remove_project: { Args: { p_project_id: string }; Returns: string[] };
      close_my_account: { Args: Record<PropertyKey, never>; Returns: string[] };
      remove_member: { Args: { p_project_id: string; p_user_id: string }; Returns: undefined };
      set_word_goal: { Args: { p_section_id: string; p_goal: number | null }; Returns: undefined };
      set_display_name: { Args: { p_name: string }; Returns: undefined };
      waiting_for_me: {
        Args: Record<PropertyKey, never>;
        Returns: { project_id: string; section_id: string | null; kind: "suggestion" | "section" | "source"; waiting: number }[];
      };
      add_section: { Args: { p_project_id: string; p_title: string }; Returns: string };
      move_section: { Args: { p_section_id: string; p_position: number }; Returns: undefined };
      save_section_steps: {
        Args: { p_section_id: string; p_base_version: number; p_client_id: string; p_steps: Json; p_content: Json };
        Returns: { status: "saved" | "conflict"; version: number };
      };
      set_section_status: {
        Args: { p_section_id: string; p_status: SectionStatus; p_version: number };
        Returns: undefined;
      };
      add_source: {
        Args: {
          p_project_id: string;
          p_kind: SourceKind;
          p_title: string;
          p_authors: string;
          p_year: number | null;
          p_link: string | null;
          p_file_path: string | null;
        };
        Returns: string;
      };
      review_source: { Args: { p_source_id: string; p_status: SourceStatus; p_note: string }; Returns: undefined };
      open_comment_thread: {
        Args: {
          p_thread_id: string;
          p_section_id: string;
          p_base_version: number;
          p_client_id: string;
          p_steps: Json;
          p_content: Json;
          p_body: string;
        };
        Returns: { status: "saved" | "conflict"; version: number };
      };
      reply_to_thread: { Args: { p_thread_id: string; p_body: string }; Returns: string };
      set_thread_resolved: { Args: { p_thread_id: string; p_resolved: boolean }; Returns: undefined };
      mark_thread_read: { Args: { p_thread_id: string }; Returns: undefined };
      unread_comments: {
        Args: Record<string, never>;
        Returns: { project_id: string; section_id: string; thread_id: string; unread: number }[];
      };
      request_ai_suggestion: {
        Args: { p_request_id: string; p_section_id: string; p_kind: SuggestionKind; p_original: string };
        Returns: undefined;
      };
      /** Needs the secret key: the server only. */
      record_ai_suggestion: {
        Args: { p_request_id: string; p_suggested: string; p_model: string; p_prompt_version: string };
        Returns: undefined;
      };
      /** Needs the secret key: the server only. */
      send_contact_message: {
        Args: { p_name: string; p_email: string; p_message: string };
        Returns: undefined;
      };
      decide_ai_suggestion: {
        Args: {
          p_suggestion_id: string;
          p_decision: SuggestionDecision;
          p_note: string;
          p_base_version?: number;
          p_client_id?: string;
          p_steps?: Json;
          p_content?: Json;
        };
        Returns: { status: "saved" | "conflict" | "text_changed"; version: number };
      };
      save_section_version: { Args: { p_section_id: string; p_version: number }; Returns: string };
      restore_section_version: {
        Args: { p_version_id: string; p_base_version: number; p_client_id: string; p_steps: Json; p_content: Json };
        Returns: { status: "saved" | "conflict"; version: number };
      };
      generate_viva_package: { Args: { p_project_id: string }; Returns: Json };
    };
    Enums: { member_role: MemberRole; citation_style: CitationStyleEnum;
      section_status: SectionStatus;
      source_kind: SourceKind;
      source_status: SourceStatus;
      suggestion_kind: SuggestionKind;
      suggestion_decision: SuggestionDecision;
      version_reason: VersionReason;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
